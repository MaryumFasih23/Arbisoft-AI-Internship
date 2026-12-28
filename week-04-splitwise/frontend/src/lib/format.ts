const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

export const formatDate = (date: string) => dateFormat.format(new Date(date));

// Days have no time zone, so they are not shifted to the local one.
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

export const formatDay = (day: string) => dayFormat.format(new Date(day));

// The local day as YYYY-MM-DD.
export const today = () => new Date().toLocaleDateString('en-CA');

const dateTimeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

export const formatDateTime = (date: string) => dateTimeFormat.format(new Date(date));
