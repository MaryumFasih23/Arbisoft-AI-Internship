const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

export const formatDate = (date: string) => dateFormat.format(new Date(date));
