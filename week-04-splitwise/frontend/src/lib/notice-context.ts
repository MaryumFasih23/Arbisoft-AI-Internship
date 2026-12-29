import { createContext, useContext } from 'react';

// Shows a short confirmation that stays visible when the page changes.
export const NoticeContext = createContext<(text: string) => void>(() => undefined);

export const useNotify = () => useContext(NoticeContext);
