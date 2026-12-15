import { useState, type FormEvent } from 'react'
import { errorMessage } from '../services/api-error'
import type { Comment } from '../types/models'
import Avatar from './Avatar'
import ProfileLink from './ProfileLink'
import ErrorMessage from './ErrorMessage'

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

interface CommentItemProps {
  comment: Comment
  isAuthor: boolean
  onUpdate: (text: string) => Promise<void>
  onDelete: () => void
}

export default function CommentItem({ comment, isAuthor, onUpdate, onDelete }: CommentItemProps) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(comment.text)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function startEditing() {
    setText(comment.text)
    setError(null)
    setEditing(true)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await onUpdate(text.trim())
      setEditing(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className="flex gap-3">
      <Avatar name={comment.author.name} color={isAuthor ? 'bg-primary' : 'bg-charcoal'} />
      <div className="min-w-0 flex-1 space-y-2 rounded-lg bg-muted-light/60 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <span>
            <ProfileLink user={comment.author} className="font-semibold text-black" />
            <span className="ml-2 text-black/50">{dateTimeFormat.format(new Date(comment.createdAt))}</span>
          </span>
          {isAuthor && !editing && (
            <span className="flex gap-3 font-semibold">
              <button type="button" onClick={startEditing} className="text-charcoal-light hover:underline">
                Edit
              </button>
              <button type="button" onClick={onDelete} className="text-primary-dark hover:underline">
                Delete
              </button>
            </span>
          )}
        </div>
        {editing ? (
          <form onSubmit={handleSubmit} className="space-y-2">
            <textarea
              rows={3}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Comment text"
              className="w-full rounded-md border border-muted bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
            />
            <ErrorMessage message={error} />
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" onClick={() => setEditing(false)} className="rounded-md px-3 py-1.5 font-semibold hover:bg-white">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !text.trim()}
                className="rounded-md bg-primary-dark px-3 py-1.5 font-semibold text-white hover:bg-primary disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        ) : (
          <p className="text-sm whitespace-pre-line text-black/80">{comment.text}</p>
        )}
      </div>
    </li>
  )
}
