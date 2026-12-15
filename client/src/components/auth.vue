<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import closeIcon from '@/assets/search/clear.svg'
import { canAutofillPasskeys, canCreatePasskeys, canUsePasskeys, signInWithPasskey, signUpWithPasskey, unusableHere, upgradeToPasskey, wasCancelled } from '@/modules/passkeys'
import { signInWithRecoveryCode } from '@/modules/recovery'
import { sendRecoveryLink } from '@/modules/accountMail'
import { settingsLink } from '@/modules/settingsNavigation'
import { signInRedirect, signInRequest } from '@/modules/signInPrompt'

// The sign-in and registration form. On its own page it opens the redirect
// (or the posts) when the account is in. Over a page (`embedded`, in the
// sign-in dialog or the Home sheet) the page stays, and a redirect the
// request named opens.
const props = defineProps<{ register?: boolean; embedded?: boolean; focus?: boolean; dismissible?: boolean }>()
const emit = defineEmits<{ done: []; dismiss: [] }>()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const name = ref('')
const email = ref('')
const password = ref('')
const remember = ref(false)
const pending = ref(false)
const error = ref('')
const recovering = ref(false)
const code = ref('')
const nameField = ref<HTMLInputElement>()

async function signedIn() {
  if (!props.embedded) {
    await router.replace(signInRedirect(route.query.redirect) ?? { name: 'posts' })
    return
  }
  const redirect = signInRequest.value?.redirect
  signInRequest.value = undefined
  emit('done')
  if (redirect && redirect !== route.fullPath) await router.push(redirect)
}

const linkSent = ref(false)
/** Where a registration link went; the form then says to open it. */
const mailedTo = ref('')

/** Emails a link that gets the account back, if it has verified the address. */
async function emailLink() {
  pending.value = true
  error.value = ''
  try {
    await sendRecoveryLink(email.value.trim())
    linkSent.value = true
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not send the link.'
  } finally {
    pending.value = false
  }
}

/** Signs in with a recovery code, then opens Passkeys to add a new one. */
async function recover() {
  stopAutofill()
  pending.value = true
  error.value = ''
  try {
    await signInWithRecoveryCode(code.value)
    code.value = ''
    if (props.embedded) emit('done')
    await router.replace(settingsLink('account', 'security', 'passkeys'))
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not sign in.'
  } finally {
    pending.value = false
  }
}

/** Creates the account with a passkey and the name alone. */
async function createWithPasskey() {
  if (!nameField.value?.reportValidity()) return
  pending.value = true
  error.value = ''
  try {
    if (await signUpWithPasskey(name.value.trim(), remember.value)) await signedIn()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not create the account.'
  } finally {
    pending.value = false
  }
}

async function submit() {
  if (recovering.value) return recover()
  stopAutofill()
  pending.value = true
  error.value = ''
  try {
    const credentials = { email: email.value, password: password.value, remember: remember.value }
    if (props.register) {
      await auth.register(name.value, credentials)
      password.value = ''
      mailedTo.value = email.value
      return
    }
    await auth.login(credentials)
    void upgradeToPasskey()
    await signedIn()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not sign in.'
    void offerAutofill()
  } finally {
    pending.value = false
  }
}

// Sign-in offers passkeys two ways: in the email field's autofill, which
// waits in the background, and with a button. A waiting autofill request is
// renewed before the server's five-minute ceremony runs out, and stopped
// before any other sign-in starts. A request that fails is not retried at
// once: the failure is quiet and the next try waits for the renewal, so an
// offline or rate-limited endpoint is not hammered. Nobody asked for the
// autofill request, so its failures never reach the form's error line, which
// belongs to what the person just did (a wrong password stays the message).
// A browser that refuses passkeys at this address is not asked again.
const passkeys = ref(false)
let autofill: AbortController | undefined
let renewal: ReturnType<typeof setTimeout> | undefined
let unmounted = false

function stopAutofill() {
  clearTimeout(renewal)
  autofill?.abort()
  autofill = undefined
}

async function offerAutofill() {
  if (props.register || unmounted || autofill || !await canAutofillPasskeys() || unmounted || autofill) return
  const controller = autofill = new AbortController()
  renewal = setTimeout(() => {
    stopAutofill()
    void offerAutofill()
  }, 4 * 60_000)
  try {
    if (!await signInWithPasskey(() => remember.value, { mediation: 'conditional', signal: controller.signal })) return
    stopAutofill()
    await signedIn()
  } catch (reason) {
    if (controller.signal.aborted || wasCancelled(reason)) return
    clearTimeout(renewal)
    if (unusableHere(reason)) return
    renewal = setTimeout(() => {
      stopAutofill()
      void offerAutofill()
    }, 4 * 60_000)
  }
}

// The recovery form has no field for passkey autofill to attach to.
function enterRecovery() {
  stopAutofill()
  recovering.value = true
  error.value = ''
}

function leaveRecovery() {
  recovering.value = false
  linkSent.value = false
  error.value = ''
  void offerAutofill()
}

async function usePasskey() {
  stopAutofill()
  pending.value = true
  error.value = ''
  try {
    if (await signInWithPasskey(() => remember.value)) await signedIn()
    else void offerAutofill()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not sign in.'
    void offerAutofill()
  } finally {
    pending.value = false
  }
}

onMounted(async () => {
  passkeys.value = props.register ? await canCreatePasskeys() : await canUsePasskeys()
  void offerAutofill()
})
onBeforeUnmount(() => {
  unmounted = true
  stopAutofill()
})
</script>

<template>
  <div :class="['auth', { 'auth-page': !embedded }]">
    <form class="auth-card stack" :class="{ card: !embedded }" @submit.prevent="submit">
      <header class="auth-header">
        <img v-if="!embedded" class="auth-mark" src="@/assets/logo.svg" alt="">
        <h1 class="auth-title grad-type">{{ register ? 'Create account' : 'Sign in' }}</h1>
        <button v-if="dismissible" class="button button-quiet button-icon button-m auth-close" type="button" aria-label="Close" data-tip="Close" @click="emit('dismiss')">
          <img :src="closeIcon" alt="">
        </button>
      </header>

      <template v-if="mailedTo">
        <p class="auth-sent" role="status">
          Tanaka sent a link to <strong>{{ mailedTo }}</strong>. Open it to finish your account. It works for an hour.
        </p>
        <button class="button button-quiet button-block" type="button" @click="mailedTo = ''">Back</button>
      </template>

      <template v-else-if="recovering">
        <label class="field">
          Recovery code
          <input v-model="code" :required="!linkSent" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-…">
        </label>
        <button class="button button-primary button-block" type="submit" :disabled="pending">
          {{ pending ? 'One moment…' : 'Sign in' }}
        </button>
        <p class="auth-or">or</p>
        <label class="field">
          Email
          <input v-model="email" type="email" maxlength="254" autocomplete="username">
        </label>
        <p v-if="linkSent" class="notice" role="status">
          If an account has verified this address, a link is on its way. It works once, for an hour.
        </p>
        <button class="button button-block" type="button" :disabled="pending || !email" @click="emailLink">
          {{ linkSent ? 'Send again' : 'Email me a link' }}
        </button>
        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <button class="button button-quiet button-block" type="button" :disabled="pending" @click="leaveRecovery">
          Back
        </button>
      </template>

      <template v-else>
        <label v-if="register" class="field">
          Name
          <input ref="nameField" v-model="name" required maxlength="100" autocomplete="name">
        </label>
        <!-- Applies to every way in below, so it comes before them -->
        <label v-if="!register" class="check auth-remember">
          <input v-model="remember" type="checkbox">
          Keep me signed in
        </label>
        <template v-if="passkeys">
          <button class="button button-primary button-block" type="button" :disabled="pending" @click="register ? createWithPasskey() : usePasskey()">
            {{ register ? 'Create with a passkey' : 'Sign in with a passkey' }}
          </button>
          <p class="auth-or">or</p>
        </template>

        <label class="field">
          Email
          <input v-model="email" type="email" required maxlength="254" :autofocus="focus" :autocomplete="register ? 'username' : 'username webauthn'">
        </label>
        <label class="field">
          Password
          <input
            v-model="password"
            type="password"
            required
            :minlength="register ? 12 : undefined"
            :autocomplete="register ? 'new-password' : 'current-password'"
          >
        </label>

        <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
        <button class="button button-block" :class="{ 'button-primary': !passkeys }" type="submit" :disabled="pending">
          {{ pending ? 'One moment…' : register ? (passkeys ? 'Create with password' : 'Create account') : passkeys ? 'Sign in with password' : 'Sign in' }}
        </button>
      </template>

      <footer v-if="!mailedTo && !recovering" class="auth-footer">
        <button v-if="!register" class="button button-quiet button-s" type="button" :disabled="pending" @click="enterRecovery">
          Can’t sign in?
        </button>
        <RouterLink :to="{ name: register ? 'signin' : 'signup', query: route.query }" @click="embedded && emit('done')">
          {{ register ? 'Have an account? Sign in' : 'Create an account' }}
        </RouterLink>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.auth-page {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  min-height: calc(100svh - var(--safe-top) - var(--safe-bottom));
  padding: 2rem 1.25rem 8rem;
}
/* Below the desktop header the page has the window less the header */
@media (min-width: 1025px) {
  .auth-page {
    min-height: calc(100svh - var(--header-height) - var(--safe-top));
    padding-block-end: 3rem;
  }
}

.auth-card {
  width: min(100%, 24rem);
  margin-inline: auto;
  text-align: start;
}

.card.auth-card {
  padding: 2rem 1.5rem;
}

.auth-header {
  position: relative;
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  margin-block-end: var(--space-2);
  text-align: center;
}

/* Centred on the title, which is the header's only row when embedded */
.auth-close {
  position: absolute;
  inset-block: 0;
  inset-inline-end: -0.75rem;
  /* A fixed height, or the inset would stretch the round button */
  height: var(--size-m);
  margin-block: auto;
}

.auth-mark {
  width: 3.5rem;
  height: 3.5rem;
  margin-block-end: 0.5rem;
}

.auth-title {
  margin: 0;
  font-size: var(--type-display);
  font-weight: 800;
}

.auth-remember {
  justify-self: center;
}

.auth-or {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  text-align: center;
}

.auth-sent {
  margin: 0;
  font-size: var(--type-body);
  line-height: 1.45;
  text-align: center;
}

.auth-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--type-body);
}

/* Alone in the row (registration) the link centres */
.auth-footer > :only-child {
  margin-inline: auto;
}

.auth-footer a {
  font-weight: 700;
}
</style>
