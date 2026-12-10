import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createTestApi, renderApp } from '../test/renderApp'

describe('ProfilePage', () => {
  it('shows a loading state and then both profiles', async () => {
    renderApp('/')

    expect(screen.getByRole('status')).toHaveTextContent('Loading profiles')
    expect(await screen.findByRole('link', { name: 'Maryum' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ayesha' })).toBeInTheDocument()
  })

  it('opens the conversation from the selected profile', async () => {
    const { user } = renderApp('/')

    await user.click(await screen.findByRole('link', { name: 'Maryum' }))

    expect(await screen.findByRole('heading', { name: 'Ayesha' })).toBeInTheDocument()
    expect(screen.getByText('Chatting as Maryum')).toBeInTheDocument()
  })

  it('shows an error and recovers when retrying', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'getUsers').mockRejectedValueOnce(new Error('Could not reach the server.'))
    const { user } = renderApp('/', api)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('link', { name: 'Ayesha' })).toBeInTheDocument()
  })
})
