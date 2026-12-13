import { ref } from 'vue'

// Signing in from an open page happens over it: in a dialog on a wide
// screen, in the Home sheet on a phone. The page stays, and the place that
// needed an account (the redirect) opens once the account is in. A visit
// straight to /signin still gets the page.

export const signInRequest = ref<{ redirect?: string }>()

/** Asks for sign-in over the current page. */
export function openSignIn(redirect?: string) {
  signInRequest.value = { redirect }
}

/** The local path to open after signing in, if the request named one. */
export function signInRedirect(value: unknown) {
  return typeof value === 'string' && /^\/[a-z0-9]/i.test(value) ? value : undefined
}
