import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useAppDispatch } from '../../../store/hooks'
import type { User } from '../../../types'
import { sendMessage } from '../messagesSlice'
import './MessageComposer.css'

export const MAX_MESSAGE_LENGTH = 1000

interface MessageComposerProps {
  currentUser: User
  partner: User
}

// Text box for writing a new message; Enter sends and Shift+Enter adds a new line.
function MessageComposer({ currentUser, partner }: MessageComposerProps) {
  const dispatch = useAppDispatch()
  const [text, setText] = useState('')
  const [isSending, setIsSending] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const canSend = text.trim().length > 0 && !isSending

  // Sends the draft and clears it only if the server accepted it.
  async function sendDraft() {
    if (!canSend) return
    setIsSending(true)
    const result = await dispatch(
      sendMessage({ senderId: currentUser.id, receiverId: partner.id, content: text }),
    )
    setIsSending(false)
    if (sendMessage.fulfilled.match(result)) {
      setText('')
      inputRef.current?.focus()
    }
  }

  // Submits the form through the same path as the send button.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendDraft()
  }

  // Sends on Enter unless Shift is held or an input method is composing text.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void sendDraft()
    }
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <label className="visually-hidden" htmlFor="message-input">
        Message {partner.name}
      </label>
      <textarea
        id="message-input"
        ref={inputRef}
        className="composer__input"
        rows={1}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder={`Message ${partner.name}`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <button
        type="submit"
        className="composer__send"
        disabled={!canSend}
        aria-label="Send message"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M5 12h13M12 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
    </form>
  )
}

export default MessageComposer
