import { createFileRoute, redirect } from '@tanstack/react-router'

// The chat no longer has a URL. Anyone landing here (typed, bookmarked, an old
// notification, history) is sent to the home screen, replacing this entry so it
// does not stay in history.
export const Route = createFileRoute('/secret-chat')({
  beforeLoad: () => {
    throw redirect({ to: '/', replace: true })
  },
  component: () => null,
})
