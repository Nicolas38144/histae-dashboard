import type { MessageKey } from '../../i18n/catalogs';
import { defaultForecastInputs, type ForecastField } from './model';

type Assumption = {
  field: ForecastField;
  label: MessageKey;
  unit?: '%' | '€' | 'USD';
  min?: number;
  max?: number;
  integer?: boolean;
};

const percentage = (field: ForecastField, label: MessageKey): Assumption => ({ field, label, unit: '%', max: 100 });

export const forecastAssumptionGroups: Array<{ title: MessageKey; fields: Assumption[] }> = [
  {
    title: 'forecast.population',
    fields: [
      { field: 'activeUsers', label: 'forecast.activeUsers', integer: true },
      percentage('premiumConversion', 'forecast.premiumConversion'),
      { field: 'monthlyPrice', label: 'forecast.monthlyPrice', unit: '€' },
      { field: 'yearlyPrice', label: 'forecast.yearlyPrice', unit: '€' },
      percentage('yearlyPremiumShare', 'forecast.yearlyPremiumShare'),
    ],
  },
  {
    title: 'forecast.advertising',
    fields: [
      { field: 'profilesPerDay', label: 'forecast.profilesPerDay' },
      { field: 'profilesPerNativeAd', label: 'forecast.profilesPerNativeAd', min: 1 },
      { field: 'activeDaysPerWeek', label: 'forecast.activeDaysPerWeek', max: 7 },
      percentage('nativeFillRate', 'forecast.nativeFillRate'),
      { field: 'nativeEcpm', label: 'forecast.nativeEcpm', unit: '€' },
      { field: 'rewardedAdsPerWeek', label: 'forecast.rewardedAdsPerWeek', integer: true },
      percentage('rewardedUsage', 'forecast.rewardedUsage'),
      { field: 'rewardedEcpm', label: 'forecast.rewardedEcpm', unit: '€' },
    ],
  },
  {
    title: 'forecast.expenses',
    fields: [
      { field: 'hostingPerMonth', label: 'forecast.hostingPerMonth', unit: '€' },
      { field: 'smsPerSignup', label: 'forecast.smsPerSignup', unit: '€' },
      { field: 'signupRate', label: 'forecast.signupRate', unit: '%' },
      percentage('appleShare', 'forecast.appleShare'),
    ],
  },
  {
    title: 'forecast.commissions',
    fields: [
      percentage('googleCommission', 'forecast.googleCommission'),
      percentage('appleReducedCommission', 'forecast.appleReducedCommission'),
      percentage('appleStandardCommission', 'forecast.appleStandardCommission'),
      { field: 'appleThresholdUsd', label: 'forecast.appleThresholdUsd', unit: 'USD' },
      { field: 'eurPerUsd', label: 'forecast.eurPerUsd', unit: '€' },
      { field: 'priorAppleNet', label: 'forecast.priorAppleNet', unit: '€' },
    ],
  },
  {
    title: 'forecast.timing',
    fields: [
      { field: 'weeksPerYear', label: 'forecast.weeksPerYear', min: 1 },
      percentage('signupsAtMonth1', 'forecast.signupsAtMonth1'),
      percentage('signupsAtMonth3', 'forecast.signupsAtMonth3'),
      percentage('signupsAtMonth6', 'forecast.signupsAtMonth6'),
    ],
  },
];

export const forecastAssumptions = forecastAssumptionGroups.flatMap(({ fields }) => fields);

export type ForecastDraft = Partial<Record<ForecastField, string>>;

export function readForecastDraft(draft: ForecastDraft) {
  const inputs = { ...defaultForecastInputs };
  const errors = new Set<ForecastField>();

  for (const { field, min = 0, max = Number.MAX_SAFE_INTEGER, integer } of forecastAssumptions) {
    const raw = draft[field]?.trim();
    if (raw === undefined) continue;

    const number = Number(raw.replace(',', '.'));
    if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw) || number < min || number > max
      || (integer && !Number.isInteger(number))) {
      errors.add(field);
    } else {
      inputs[field] = number;
    }
  }

  const invalidSignupOrder = inputs.signupsAtMonth1 > inputs.signupsAtMonth3 || inputs.signupsAtMonth3 > inputs.signupsAtMonth6;
  return { inputs, errors, invalidSignupOrder };
}
