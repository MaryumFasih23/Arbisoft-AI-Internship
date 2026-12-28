const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

export const formatDate = (date: string) => dateFormat.format(new Date(date));

const dateTimeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

export const formatDateTime = (date: string) => dateTimeFormat.format(new Date(date));
