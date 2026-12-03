import { CalendarMonthOutlined, ExpandMore, GroupsOutlined, PaidOutlined, TrendingUpOutlined } from '@mui/icons-material';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, FormControlLabel, InputAdornment,
  Paper, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useState } from 'react';
import { MetricCard } from '../components/MetricCard';
import { PageHeader } from '../components/PageHeader';
import { forecastAssumptionGroups, readForecastDraft } from '../features/forecast/assumptions';
import {
  calculateForecast, conversionScenarios, defaultForecastInputs, type ForecastField, type ForecastInputs,
} from '../features/forecast/model';
import {
  defaultForecastPreferences, readForecastPreferences, saveForecastPreferences, type ForecastPreferences,
} from '../features/forecast/preferences';
import type { MessageKey } from '../i18n/catalogs';
import { t } from '../i18n/core';
import { useLocale } from '../i18n/useLocale';
import { formatMoney, formatNumber } from '../utils/format';

const money = (euros: number) => formatMoney(euros * 100, 'EUR');
const numberStyle = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;
const tableStyle = {
  '& .MuiTableCell-root': { px: { xs: 1, sm: 2 } },
  '& .MuiTableCell-head': { whiteSpace: { xs: 'normal', sm: 'nowrap' } },
} as const;
const scenarioSubscriberColumn = { display: { xs: 'none', sm: 'table-cell' } } as const;

export default function Forecast() {
  useLocale();
  const [preferences, setPreferences] = useState(readForecastPreferences);
  const { draft, appleProgram } = preferences;
  const { inputs, errors, invalidSignupOrder } = readForecastDraft(draft);
  const forecast = errors.size || invalidSignupOrder ? null : calculateForecast(inputs, appleProgram);

  const updatePreferences = (next: ForecastPreferences) => {
    setPreferences(next);
    saveForecastPreferences(next);
  };
  const updateDraft = (field: ForecastField, value: string) => {
    updatePreferences({ ...preferences, draft: { ...draft, [field]: value } });
  };

  return <Stack spacing={2.5}>
    <PageHeader title={t('forecast.title')} description={t('forecast.description')}
      actions={<Button variant="outlined" onClick={() => updatePreferences(defaultForecastPreferences)}>{t('forecast.reset')}</Button>} />

    {forecast && <Box sx={{
      display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: 1.5, sm: 2 },
      '& .MuiPaper-root': { p: { xs: 1.5, sm: 2.5 }, minHeight: { xs: 96, sm: 132 } },
      '& .MuiTypography-h3': { fontSize: { xs: '1.35rem', sm: '2.5rem', xl: '2.75rem' }, overflowWrap: 'anywhere' },
      '& .MuiTypography-h3 .MuiSvgIcon-root': { display: { xs: 'none', sm: 'inline-block' } },
    }}>
      <MetricCard label={t('forecast.annualResult')} value={money(forecast.annual.result)}
        icon={<TrendingUpOutlined color={forecast.annual.result < 0 ? 'error' : 'primary'} />}
        accent={forecast.annual.result < 0 ? 'error.main' : 'primary.main'} />
      <MetricCard label={t('forecast.annualRevenue')} value={money(forecast.annual.revenue)}
        icon={<PaidOutlined color="secondary" />} accent="secondary.main" />
      <MetricCard label={t('forecast.averageMonthlyResult')} value={money(forecast.annual.result / 12)}
        icon={<CalendarMonthOutlined color="primary" />} />
      <MetricCard label={t('forecast.premiumUsers')} value={formatNumber(forecast.premiumUsers, { maximumFractionDigits: 1 })}
        icon={<GroupsOutlined color="primary" />} />
    </Box>}

    <Typography variant="body2" color="text.secondary">{t('forecast.modelNote')}</Typography>
    {!forecast && <Alert severity="warning">
      {t(invalidSignupOrder ? 'forecast.signupOrder' : 'forecast.correctInputs')}
    </Alert>}

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(300px, 0.8fr) minmax(0, 1.4fr)' }, gap: 2.5, alignItems: 'start' }}>
      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Typography component="h2" variant="h6" sx={{ p: 2.5 }}>{t('forecast.assumptions')}</Typography>
        {forecastAssumptionGroups.map(({ title, fields }, index) => (
          <Accordion key={title} disableGutters elevation={0} defaultExpanded={index === 0}
            sx={{ borderTop: 1, borderColor: 'divider', '&::before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 2.5 }}>
              <Typography fontWeight={650}>{t(title)}</Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pb: 2.5 }}>
              {title === 'forecast.commissions' && <FormControlLabel sx={{ mb: 1.5 }}
                control={<Switch checked={appleProgram} onChange={(event) => updatePreferences({ ...preferences, appleProgram: event.target.checked })} />}
                label={t('forecast.appleProgram')} />}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'minmax(0, 1fr)', xl: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                {fields.map(({ field, label, unit, integer }) => (
                  <TextField key={field} label={t(label)} size="small"
                    value={draft[field] ?? defaultForecastInputs[field]}
                    error={errors.has(field)}
                    helperText={errors.has(field) ? t('forecast.invalidValue') : undefined}
                    onChange={(event) => updateDraft(field, event.target.value)}
                    slotProps={{
                      htmlInput: { inputMode: integer ? 'numeric' : 'decimal' },
                      input: { endAdornment: unit && <InputAdornment position="end">{unit}</InputAdornment> },
                    }} />
                ))}
              </Box>
            </AccordionDetails>
          </Accordion>
        ))}
      </Paper>
      {forecast && <ForecastResults inputs={inputs} appleProgram={appleProgram} forecast={forecast}
        onApply={(conversion) => updateDraft('premiumConversion', String(conversion))} />}
    </Box>
  </Stack>;
}

function ForecastResults({ inputs, appleProgram, forecast, onApply }: {
  inputs: ForecastInputs;
  appleProgram: boolean;
  forecast: ReturnType<typeof calculateForecast>;
  onApply: (conversion: number) => void;
}) {
  const { annual, periods } = forecast;
  const breakdown: Array<{ label: MessageKey; value: number; total?: boolean }> = [
    { label: 'forecast.monthlySubscriptions', value: annual.monthlySales },
    { label: 'forecast.yearlySubscriptions', value: annual.yearlySales },
    { label: 'forecast.nativeAds', value: annual.nativeAdSales },
    { label: 'forecast.rewardedAds', value: annual.rewardedAdSales },
    { label: 'forecast.revenue', value: annual.revenue, total: true },
    { label: 'forecast.appleFees', value: annual.appleFees },
    { label: 'forecast.googleFees', value: annual.googleFees },
    { label: 'forecast.sms', value: annual.sms },
    { label: 'forecast.hosting', value: annual.hosting },
    { label: 'forecast.costs', value: annual.costs, total: true },
  ];
  const scenarioOptions = [
    { label: 'forecast.current' as const, conversion: inputs.premiumConversion },
    ...conversionScenarios,
  ];
  const scenarios = scenarioOptions.map(({ label, conversion }) => {
    const projection = conversion === inputs.premiumConversion
      ? forecast
      : calculateForecast({ ...inputs, premiumConversion: conversion }, appleProgram);
    return { label, conversion, premiumUsers: projection.premiumUsers, result: projection.annual.result };
  });
  const maxScenarioResult = Math.max(1, ...scenarios.map(({ result }) => Math.abs(result)));

  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Typography component="h2" variant="h6" sx={{ p: 2.5 }}>{t('forecast.cumulative')}</Typography>
      <TableContainer>
        <Table size="small" aria-label={t('forecast.cumulative')} sx={tableStyle}>
          <TableHead><TableRow>
            <TableCell>{t('forecast.horizon')}</TableCell>
            <TableCell align="right">{t('forecast.revenue')}</TableCell>
            <TableCell align="right">{t('forecast.costs')}</TableCell>
            <TableCell align="right">{t('forecast.result')}</TableCell>
          </TableRow></TableHead>
          <TableBody>{periods.map((period) => <TableRow key={period.months}
            sx={{ bgcolor: period.months === annual.months ? 'action.selected' : undefined }}>
            <TableCell component="th" scope="row">{t('forecast.months', { count: period.months })}</TableCell>
            <TableCell align="right" sx={numberStyle}>{money(period.revenue)}</TableCell>
            <TableCell align="right" sx={numberStyle}>{money(period.costs)}</TableCell>
            <TableCell align="right" sx={{ ...numberStyle, fontWeight: 700, color: period.result < 0 ? 'error.main' : 'text.primary' }}>{money(period.result)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </TableContainer>
    </Paper>

    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Box sx={{ p: 2.5 }}>
        <Typography component="h2" variant="h6">{t('forecast.scenarios')}</Typography>
        <Typography variant="body2" color="text.secondary">{t('forecast.scenariosNote')}</Typography>
      </Box>
      <TableContainer>
        <Table size="small" aria-label={t('forecast.scenarios')} sx={tableStyle}>
          <TableHead><TableRow>
            <TableCell>{t('forecast.scenario')}</TableCell>
            <TableCell align="right">{t('forecast.conversion')}</TableCell>
            <TableCell align="right" sx={scenarioSubscriberColumn}>{t('forecast.premiumUsers')}</TableCell>
            <TableCell align="right">{t('forecast.annualResult')}</TableCell>
            <TableCell align="right">{t('common.action')}</TableCell>
          </TableRow></TableHead>
          <TableBody>{scenarios.map((scenario) => {
            const current = scenario.label === 'forecast.current';
            const { result } = scenario;
            return <TableRow key={scenario.label} sx={{ bgcolor: current ? 'action.selected' : undefined }}>
              <TableCell component="th" scope="row">{t(scenario.label)}</TableCell>
              <TableCell align="right" sx={numberStyle}>{formatNumber(scenario.conversion / 100, { style: 'percent', maximumFractionDigits: 2 })}</TableCell>
              <TableCell align="right" sx={{ ...numberStyle, ...scenarioSubscriberColumn }}>{formatNumber(scenario.premiumUsers, { maximumFractionDigits: 1 })}</TableCell>
              <TableCell align="right" sx={{ ...numberStyle, fontWeight: current ? 700 : 500, color: result < 0 ? 'error.main' : 'text.primary' }}>
                {money(result)}
                <Box aria-hidden sx={{ height: 3, width: '100%', mt: 0.5, borderRadius: 1, bgcolor: 'action.hover' }}>
                  <Box sx={{ height: '100%', width: `${Math.abs(result) / maxScenarioResult * 100}%`,
                    ml: 'auto', borderRadius: 1, bgcolor: result < 0 ? 'error.main' : 'primary.main' }} />
                </Box>
              </TableCell>
              <TableCell align="right">{!current && <Button size="small" disabled={scenario.conversion === inputs.premiumConversion}
                aria-label={t('forecast.applyScenario', { scenario: t(scenario.label) })}
                onClick={() => onApply(scenario.conversion)}>{t('forecast.useScenario')}</Button>}</TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
      </TableContainer>
    </Paper>

    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Box sx={{ p: 2.5 }}>
        <Typography component="h2" variant="h6">{t('forecast.breakdown')}</Typography>
        <Typography variant="body2" color="text.secondary">{t('forecast.activity', {
          free: formatNumber(forecast.freeUsers, { maximumFractionDigits: 1 }),
          native: formatNumber(forecast.nativeImpressions / 12, { maximumFractionDigits: 0 }),
          rewarded: formatNumber(forecast.rewardedImpressions / 12, { maximumFractionDigits: 0 }),
        })}</Typography>
      </Box>
      <TableContainer>
        <Table size="small" aria-label={t('forecast.breakdown')} sx={tableStyle}>
          <TableHead><TableRow>
            <TableCell>{t('forecast.item')}</TableCell>
            <TableCell align="right">{t('forecast.monthlyAverage')}</TableCell>
            <TableCell align="right">{t('forecast.annual')}</TableCell>
          </TableRow></TableHead>
          <TableBody>{breakdown.map(({ label, value, total }) => <TableRow key={label}
            sx={total ? { bgcolor: 'action.hover', '& > *': { fontWeight: 700 } } : undefined}>
            <TableCell component="th" scope="row">{t(label)}</TableCell>
            <TableCell align="right" sx={numberStyle}>{money(value / 12)}</TableCell>
            <TableCell align="right" sx={numberStyle}>{money(value)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </TableContainer>
    </Paper>
  </Stack>;
}
