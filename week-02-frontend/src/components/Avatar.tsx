import type { User } from '../types'
import './Avatar.css'

interface AvatarProps {
  user: User
  size: number
}

// Shows a user's round avatar; the name is always shown nearby, so the image is decorative.
function Avatar({ user, size }: AvatarProps) {
  return (
    <img
      className="avatar"
      src={import.meta.env.BASE_URL + user.avatar}
      alt=""
      width={size}
      height={size}
    />
  )
}

export default Avatar
