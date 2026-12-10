import { cleanup, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestApi, renderApp } from './test/renderApp'

// Finds the list item of a message by its text.
function messageItem(text: string) {
  return screen.getByText(text).closest('li') as HTMLElement
}

describe('Messenger workflow', () => {
  it('lets both users chat, switch profiles and keep messages after a refresh', async () => {
    const { user } = renderApp('/', createTestApi([]))

    await user.click(await screen.findByRole('link', { name: 'Maryum' }))
    await user.type(
      await screen.findByRole('textbox', { name: 'Message Ayesha' }),
      'Coffee?{Enter}',
    )
    expect(await screen.findByText('Coffee?')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Switch profile' }))
    await user.click(await screen.findByRole('link', { name: 'Ayesha' }))

    expect(messageItem('Coffee?')).not.toHaveClass('message--own')
    await user.type(screen.getByRole('textbox', { name: 'Message Maryum' }), 'Yes please!{Enter}')
    expect(await screen.findByText('Yes please!')).toBeInTheDocument()
    expect(messageItem('Yes please!')).toHaveClass('message--own')

    cleanup()
    renderApp('/chat/maryum', createTestApi([]))

    expect(await screen.findByText('Yes please!')).toBeInTheDocument()
    expect(messageItem('Coffee?')).toHaveClass('message--own')
    expect(messageItem('Yes please!')).not.toHaveClass('message--own')
  })
})
