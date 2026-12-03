export const forecastHorizons = [1, 3, 6, 12] as const;
export type ForecastHorizon = typeof forecastHorizons[number];

export const defaultForecastInputs = {
  activeUsers: 1_000,
  premiumConversion: 6,
  monthlyPrice: 5,
  yearlyPrice: 48,
  yearlyPremiumShare: 50,
  profilesPerDay: 60,
  profilesPerNativeAd: 15,
  activeDaysPerWeek: 7,
  nativeFillRate: 100,
  nativeEcpm: 3,
  rewardedAdsPerWeek: 3,
  rewardedUsage: 4,
  rewardedEcpm: 7,
  hostingPerMonth: 0,
  smsPerSignup: 0.04,
  signupRate: 100,
  appleShare: 50,
  googleCommission: 15,
  appleReducedCommission: 15,
  appleStandardCommission: 30,
  appleThresholdUsd: 1_000_000,
  eurPerUsd: 0.9,
  priorAppleNet: 0,
  weeksPerYear: 52,
  signupsAtMonth1: 100,
  signupsAtMonth3: 100,
  signupsAtMonth6: 100,
};

export type ForecastField = keyof typeof defaultForecastInputs;
export type ForecastInputs = Record<ForecastField, number>;

export const conversionScenarios = [
  { label: 'forecast.prudent', conversion: 1 },
  { label: 'forecast.central', conversion: 3 },
  { label: 'forecast.favorable', conversion: 5 },
  { label: 'forecast.veryFavorable', conversion: 7 },
] as const;

export function calculateForecast(inputs: ForecastInputs, appleProgram: boolean) {
  const premiumUsers = inputs.activeUsers * inputs.premiumConversion / 100;
  const freeUsers = inputs.activeUsers - premiumUsers;
  const yearlyPremium = premiumUsers * inputs.yearlyPremiumShare / 100;
  const monthlyPremium = premiumUsers - yearlyPremium;
  const nativeImpressions = freeUsers * (inputs.profilesPerDay / inputs.profilesPerNativeAd)
    * inputs.activeDaysPerWeek * inputs.nativeFillRate / 100 * inputs.weeksPerYear;
  const rewardedImpressions = freeUsers * inputs.rewardedAdsPerWeek * inputs.rewardedUsage / 100 * inputs.weeksPerYear;
  const yearlySignups = Math.round(inputs.activeUsers * inputs.signupRate / 100);
  const signupProgress: Record<ForecastHorizon, number> = {
    1: inputs.signupsAtMonth1,
    3: inputs.signupsAtMonth3,
    6: inputs.signupsAtMonth6,
    12: 100,
  };
  const appleReducedRate = inputs.appleReducedCommission / 100;
  const appleNetRoom = Math.max(0, inputs.appleThresholdUsd * inputs.eurPerUsd - inputs.priorAppleNet);
  // The Apple threshold is in net proceeds, so convert the remaining room to gross sales.
  const appleReducedGrossLimit = appleProgram ? appleNetRoom / Math.max(0.000001, 1 - appleReducedRate) : 0;

  const periods = forecastHorizons.map((months) => {
    const fraction = months / 12;
    const monthlySales = monthlyPremium * inputs.monthlyPrice * months;
    const yearlySales = yearlyPremium * inputs.yearlyPrice * fraction;
    const nativeAdSales = nativeImpressions * fraction * inputs.nativeEcpm / 1_000;
    const rewardedAdSales = rewardedImpressions * fraction * inputs.rewardedEcpm / 1_000;
    const premiumSales = monthlySales + yearlySales;
    const appleSales = premiumSales * inputs.appleShare / 100;
    const appleReducedSales = Math.min(appleSales, appleReducedGrossLimit);
    const appleFees = appleReducedSales * appleReducedRate
      + (appleSales - appleReducedSales) * inputs.appleStandardCommission / 100;
    const googleFees = (premiumSales - appleSales) * inputs.googleCommission / 100;
    const sms = yearlySignups * signupProgress[months] / 100 * inputs.smsPerSignup;
    const hosting = inputs.hostingPerMonth * months;
    const revenue = premiumSales + nativeAdSales + rewardedAdSales;
    const costs = appleFees + googleFees + sms + hosting;
    return {
      months, monthlySales, yearlySales, nativeAdSales, rewardedAdSales, appleFees, googleFees,
      sms, hosting, revenue, costs, result: revenue - costs,
    };
  });

  return { premiumUsers, freeUsers, nativeImpressions, rewardedImpressions, periods, annual: periods[3] };
}
