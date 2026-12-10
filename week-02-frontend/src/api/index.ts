import seed from '../../db.json'
import { createHttpApi } from './httpApi'
import { createLocalApi } from './localApi'

const apiUrl = import.meta.env.VITE_API_URL

// JSON Server is used when an API URL is configured; static hosting falls back to localStorage.
export const api = apiUrl ? createHttpApi(apiUrl) : createLocalApi(seed.users, seed.messages)

export const isDemoMode = !apiUrl
