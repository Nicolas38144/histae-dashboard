import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { calculateForecast, defaultForecastInputs } from '../../src/features/forecast/model';
import { readForecastDraft } from '../../src/features/forecast/assumptions';
import { readForecastPreferences, saveForecastPreferences } from '../../src/features/forecast/preferences';
import Forecast from '../../src/pages/Forecast';
import { renderDashboard } from '../helpers/render';

it('reconciles cumulative revenue and costs with the workbook assumptions and a 4% rewarded usage', () => {
  const forecast = calculateForecast(defaultForecastInputs, true);

  expect(forecast.premiumUsers).toBe(60);
  expect(forecast.freeUsers).toBe(940);
  expect(forecast.annual.revenue).toBeCloseTo(7386.9792, 4);
  expect(forecast.annual.costs).toBeCloseTo(526, 2);
  for (const [index, result] of [535.0816, 1685.2448, 3410.4896, 6860.9792].entries()) {
    expect(forecast.periods[index].result).toBeCloseTo(result, 4);
  }
});

it('applies the Apple threshold to net proceeds and schedules SMS costs cumulatively', () => {
  const inputs = {
    ...defaultForecastInputs,
    appleThresholdUsd: 1_000,
    eurPerUsd: 1,
    priorAppleNet: 915,
    signupsAtMonth1: 10,
    signupsAtMonth3: 40,
    signupsAtMonth6: 80,
  };
  const forecast = calculateForecast(inputs, true);

  expect(forecast.periods.map(({ sms }) => sms)).toEqual([4, 16, 32, 40]);
  expect(forecast.annual.appleFees).toBeCloseTo(471, 2);
  expect(calculateForecast(inputs, false).annual.appleFees).toBeCloseTo(486, 2);
  expect(calculateForecast({ ...inputs, activeUsers: 0, hostingPerMonth: 10 }, true).annual.result).toBe(-120);
});

it('rejects invalid limits and a decreasing signup schedule', () => {
  const { inputs, errors, invalidSignupOrder } = readForecastDraft({
    monthlyPrice: '5,50',
    rewardedUsage: '400',
    profilesPerNativeAd: '0',
    signupsAtMonth1: '70',
    signupsAtMonth3: '30',
  });
  expect(inputs.monthlyPrice).toBe(5.5);
  expect(errors).toEqual(new Set(['profilesPerNativeAd', 'rewardedUsage']));
  expect(invalidSignupOrder).toBe(true);
});

it('recalculates when applying a scenario, flags invalid input and restores defaults', async () => {
  const user = userEvent.setup();
  renderDashboard(<Forecast />);
  const input = screen.getByRole('textbox', { name: 'Conversion Premium' });
  const cumulative = screen.getByRole('table', { name: 'Résultats cumulés' });

  expect(within(cumulative).getByRole('row', { name: /12 mois/ })).toHaveTextContent(/6.?860,98/);
  await user.click(screen.getByRole('button', { name: 'Appliquer le scénario Central' }));
  expect(input).toHaveValue('3');
  expect(within(cumulative).getByRole('row', { name: /12 mois/ })).toHaveTextContent(/5.?616,33/);

  await user.clear(input);
  await user.type(input, '101');
  expect(input).toBeInvalid();
  expect(screen.queryByRole('table', { name: 'Résultats cumulés' })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Réinitialiser les hypothèses' }));
  expect(input).toHaveValue('6');
  expect(screen.getByRole('table', { name: 'Résultats cumulés' })).toBeVisible();
});

it('restores edited assumptions and the Apple setting on return and clears them on reset', async () => {
  const user = userEvent.setup();
  const { unmount } = renderDashboard(<Forecast />);
  const monthlyPrice = () => screen.getByRole('textbox', { name: 'Prix mensuel' });
  const conversion = () => screen.getByRole('textbox', { name: 'Conversion Premium' });
  const storeCommissions = () => screen.getByRole('button', { name: 'Commissions des stores' });
  const appleProgram = () => screen.findByRole('switch', { name: 'Programme Apple Small Business actif' });

  await user.click(screen.getByRole('button', { name: 'Appliquer le scénario Central' }));
  await user.clear(monthlyPrice());
  await user.type(monthlyPrice(), '5,50');
  await user.click(storeCommissions());
  await user.click(await appleProgram());
  unmount();

  renderDashboard(<Forecast />);
  expect(conversion()).toHaveValue('3');
  expect(monthlyPrice()).toHaveValue('5,50');
  await user.click(storeCommissions());
  expect(await appleProgram()).not.toBeChecked();

  await user.click(screen.getByRole('button', { name: 'Réinitialiser les hypothèses' }));
  expect(conversion()).toHaveValue('6');
  expect(monthlyPrice()).toHaveValue(String(defaultForecastInputs.monthlyPrice));
  expect(await appleProgram()).toBeChecked();
  expect(localStorage.getItem('histae_forecast')).toBeNull();
});

it('keeps only numeric forecast drafts and falls back when browser storage is malformed', () => {
  const draft = { monthlyPrice: '5,50', yearlyPrice: 'pasted text', unrelated: '100' };
  const expected = { draft: { monthlyPrice: '5,50' }, appleProgram: false };

  saveForecastPreferences({ draft, appleProgram: false });
  expect(localStorage.getItem('histae_forecast')).toBe(JSON.stringify(expected));

  localStorage.setItem('histae_forecast', JSON.stringify({ draft, appleProgram: false }));
  expect(readForecastPreferences()).toEqual(expected);

  localStorage.setItem('histae_forecast', '{');
  expect(readForecastPreferences()).toEqual({ draft: {}, appleProgram: true });
});
