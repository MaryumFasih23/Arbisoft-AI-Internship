import { useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useAppDispatch } from '../../../store/hooks'
import type { Message } from '../../../types'
import { editMessage, MAX_MESSAGE_LENGTH } from '../messagesSlice'

interface MessageEditorProps {
  message: Message
  onClose: () => void
}

// Inline form for changing the text of one of the user's own messages.
function MessageEditor({ message, onClose }: MessageEditorProps) {
  const dispatch = useAppDispatch()
  const [text, setText] = useState(message.content)
  const [isSaving, setIsSaving] = useState(false)
  const trimmed = text.trim()
  const canSave = trimmed.length > 0 && trimmed !== message.content && !isSaving

  // Saves the new text and closes the editor once the server confirms it.
  async function save() {
    if (!canSave) return
    setIsSaving(true)
    const result = await dispatch(editMessage({ id: message.id, content: text }))
    setIsSaving(false)
    if (editMessage.fulfilled.match(result)) onClose()
  }

  // Submits the edit form.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save()
  }

  // Enter saves and Escape cancels, matching the composer's shortcuts.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') onClose()
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void save()
    }
  }

  return (
    <form className="message-editor" onSubmit={handleSubmit}>
      <label className="visually-hidden" htmlFor={`edit-${message.id}`}>
        Edit message
      </label>
      <textarea
        id={`edit-${message.id}`}
        className="message-editor__input"
        maxLength={MAX_MESSAGE_LENGTH}
        value={text}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <div className="message-editor__actions">
        <button type="button" className="button button--ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="button" disabled={!canSave}>
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

export default MessageEditor
