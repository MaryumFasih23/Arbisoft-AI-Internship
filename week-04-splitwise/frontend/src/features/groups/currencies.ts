const names = new Intl.DisplayNames('en', { type: 'currency' });

export const currencies = Intl.supportedValuesOf('currency').map((code) => ({
  code,
  label: `${code} (${names.of(code)})`,
}));
