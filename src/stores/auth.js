import { defineStore } from 'pinia'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { ref } from 'firebase/database'
import { auth, db, googleProvider } from '../services/firebase'
import { onValue } from 'firebase/database'
import { ROLE_EMAILS } from '../../firebase-config.js'

const memberKey = email => String(email || '').trim().toLowerCase().replace(/[.#$\[\]\\/]/g, ',')
export const useAuthStore = defineStore('auth', {
  state: () => ({ user: null, role: 'VIEWER', memberRoles: {}, ready: false, error: '' , stopAuth: null, stopMembers: null }),
  getters: {
    isTeamLeader: s => s.role === 'TEAM LEADER',
    canPick: s => ['TEAM LEADER','PICKER'].includes(s.role)
  },
  actions: {
    resolveRole(email) {
      const normalized = String(email || '').toLowerCase()
      if ((ROLE_EMAILS['TEAM LEADER'] || []).some(x => x.toLowerCase() === normalized)) return 'TEAM LEADER'
      const assigned = this.memberRoles[memberKey(normalized)]?.role
      if (['TEAM LEADER','PICKER','VIEWER'].includes(assigned)) return assigned
      if ((ROLE_EMAILS.PICKER || []).some(x => x.toLowerCase() === normalized)) return 'PICKER'
      return 'VIEWER'
    },
    init() {
      if (this.stopAuth) return
      this.stopMembers = onValue(ref(db, 'member_roles'), snap => {
        this.memberRoles = snap.val() || {}
        if (this.user) this.role = this.resolveRole(this.user.email)
      }, error => { this.error = error.message })
      this.stopAuth = onAuthStateChanged(auth, user => {
        this.user = user
        this.role = user ? this.resolveRole(user.email) : 'VIEWER'
        this.ready = true
      })
    },
    async login() { this.error=''; await signInWithPopup(auth, googleProvider) },
    async logout() { await signOut(auth); this.user=null; this.role='VIEWER' }
  }
})