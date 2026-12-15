import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createTestApi, renderApp } from '../test/renderApp'

// Finds the list item of a message by its text.
function messageItem(text: string) {
  return screen.getByText(text).closest('li') as HTMLElement
}

describe('ChatPage', () => {
  it('shows Maryum her own messages on the right and Ayesha’s on the left', async () => {
    renderApp('/chat/maryum')

    await screen.findByText('Hello Ayesha')

    expect(messageItem('Hello Ayesha')).toHaveClass('message--own')
    expect(messageItem('Hello Ayesha')).toHaveTextContent('You:')
    expect(messageItem('Hi Maryum!')).not.toHaveClass('message--own')
    expect(messageItem('Hi Maryum!')).toHaveTextContent('Ayesha:')
  })

  it('shows the same conversation mirrored for Ayesha', async () => {
    renderApp('/chat/ayesha')

    await screen.findByText('Hi Maryum!')

    expect(screen.getByRole('heading', { name: 'Maryum' })).toBeInTheDocument()
    expect(messageItem('Hi Maryum!')).toHaveClass('message--own')
    expect(messageItem('Hello Ayesha')).not.toHaveClass('message--own')
  })

  it('only offers edit and delete on the user’s own messages', async () => {
    renderApp('/chat/maryum')

    await screen.findByText('Hello Ayesha')

    expect(
      within(messageItem('Hello Ayesha')).getByRole('button', { name: 'Edit message' }),
    ).toBeInTheDocument()
    expect(within(messageItem('Hi Maryum!')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('sends a message and clears the input', async () => {
    const { user } = renderApp('/chat/maryum')
    const input = await screen.findByRole('textbox', { name: 'Message Ayesha' })

    await user.type(input, '  See you at 5  ')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByText('See you at 5')).toBeInTheDocument()
    expect(messageItem('See you at 5')).toHaveClass('message--own')
    expect(input).toHaveValue('')
  })

  it('sends with Enter and adds a new line with Shift+Enter', async () => {
    const { user } = renderApp('/chat/maryum')
    const input = await screen.findByRole('textbox', { name: 'Message Ayesha' })

    await user.type(input, 'Line one{Shift>}{Enter}{/Shift}Line two{Enter}')

    expect(await screen.findByText(/Line one\s+Line two/)).toBeInTheDocument()
  })

  it('does not send empty or whitespace-only messages', async () => {
    const { user, api } = renderApp('/chat/maryum')
    const createMessage = vi.spyOn(api, 'createMessage')
    const input = await screen.findByRole('textbox', { name: 'Message Ayesha' })
    const sendButton = screen.getByRole('button', { name: 'Send message' })

    expect(sendButton).toBeDisabled()
    await user.type(input, '    {Enter}')

    expect(sendButton).toBeDisabled()
    expect(createMessage).not.toHaveBeenCalled()
  })

  it('edits a message and marks it as edited', async () => {
    const { user } = renderApp('/chat/maryum')
    await screen.findByText('Hello Ayesha')

    await user.click(screen.getByRole('button', { name: 'Edit message' }))
    const editor = screen.getByRole('textbox', { name: 'Edit message' })
    await user.clear(editor)
    await user.type(editor, 'Hello again')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Hello again')).toBeInTheDocument()
    expect(messageItem('Hello again')).toHaveTextContent('Edited')
  })

  it('cancels editing with Escape and blocks saving empty text', async () => {
    const { user } = renderApp('/chat/maryum')
    await screen.findByText('Hello Ayesha')

    await user.click(screen.getByRole('button', { name: 'Edit message' }))
    await user.clear(screen.getByRole('textbox', { name: 'Edit message' }))
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.keyboard('{Escape}')

    expect(screen.getByText('Hello Ayesha')).toBeInTheDocument()
  })

  it('deletes a message after confirmation', async () => {
    const { user, api } = renderApp('/chat/maryum')
    await screen.findByText('Hello Ayesha')

    await user.click(screen.getByRole('button', { name: 'Delete message' }))
    expect(screen.getByText('Delete this message?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(screen.queryByText('Hello Ayesha')).not.toBeInTheDocument()
    expect(await api.getMessages()).toHaveLength(1)
  })

  it('keeps the draft and shows an error when sending fails', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'createMessage').mockRejectedValue(
      new Error('The server responded with status 500.'),
    )
    const { user } = renderApp('/chat/maryum', api)
    const input = await screen.findByRole('textbox', { name: 'Message Ayesha' })

    await user.type(input, 'Are you there?{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('status 500')
    expect(input).toHaveValue('Are you there?')
    await user.click(screen.getByRole('button', { name: 'Dismiss error' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a loading state while messages load', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'getMessages').mockReturnValue(new Promise(() => {}))
    renderApp('/chat/maryum', api)

    expect(await screen.findByText('Loading messages…')).toBeInTheDocument()
  })

  it('shows an error when messages fail to load and retries', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'getMessages').mockRejectedValueOnce(new Error('Could not reach the server.'))
    const { user } = renderApp('/chat/maryum', api)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Hello Ayesha')).toBeInTheDocument()
  })

  it('shows an empty state when there are no messages', async () => {
    renderApp('/chat/ayesha', createTestApi([]))

    expect(await screen.findByText('No messages yet')).toBeInTheDocument()
    expect(screen.getByText('Say hello to Maryum to start the conversation.')).toBeInTheDocument()
  })

  it('redirects unknown profiles to profile selection', async () => {
    renderApp('/chat/zara')

    expect(await screen.findByRole('heading', { name: 'Who’s chatting?' })).toBeInTheDocument()
  })
})
