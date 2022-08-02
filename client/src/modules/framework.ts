import { type App } from 'vue'

import PrimeVue from 'primevue/config'

import 'primevue/resources/themes/lara-light-blue/theme.css'
import 'primevue/resources/primevue.min.css'
import 'primeicons/primeicons.css'
import 'primeflex/primeflex.css'

import TButton from 'primevue/button'
import TInputText from 'primevue/inputtext'
import TCheckbox from 'primevue/checkbox'

export default function install(app: App) {
  app.use(PrimeVue, { inputStyle: 'filled' })
  app.component('TButton', TButton)
  app.component('TInputText', TInputText)
  app.component('TCheckbox', TCheckbox)
}
