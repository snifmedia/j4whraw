import { defineStore } from 'pinia'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { onValue, ref } from 'firebase/database'
import { auth, db, googleProvider } from '../services/firebase'
import { ROLE_EMAILS } from '../../firebase-config.js'

const memberKey = email => String(email || '').trim().toLowerCase().replace(/[.#$\[\]\\/]/g, ',')
export const useAuthStore = defineStore('auth', {
  state: () => ({ user: null, role: 'VIEW', memberRoles: {}, ready: false, error: '', stopAuth: null, stopMembers: null }),
  getters: {
    isTeamLeader: s => s.role === 'STOCK CONTROLLER',
    isStockController: s => s.role === 'STOCK CONTROLLER',
    canPick: s => ['STOCK CONTROLLER','PICKER'].includes(s.role)
  },
  actions: {
    resolveRole(email) {
      const normalized = String(email || '').trim().toLowerCase()
      if ((ROLE_EMAILS['STOCK CONTROLLER'] || ROLE_EMAILS['TEAM LEADER'] || []).some(x => x.toLowerCase() === normalized)) return 'STOCK CONTROLLER'
      const assigned = this.memberRoles[memberKey(normalized)]?.role
      if (assigned === 'TEAM LEADER') return 'STOCK CONTROLLER'
      if (assigned === 'VIEWER') return 'VIEW'
      if (['STOCK CONTROLLER','PICKER','VIEW'].includes(assigned)) return assigned
      if ((ROLE_EMAILS.PICKER || []).some(x => x.toLowerCase() === normalized)) return 'PICKER'
      return 'VIEW'
    },
    init() {
      if (this.stopAuth) return
      this.stopAuth = onAuthStateChanged(auth, user => {
        this.error = ''
        this.user = user
        this.memberRoles = {}
        this.role = user ? this.resolveRole(user.email) : 'VIEW'
        if (this.stopMembers) { this.stopMembers(); this.stopMembers = null }
        if (user) {
          this.stopMembers = onValue(ref(db, 'member_roles'), snap => {
            this.memberRoles = snap.val() || {}
            this.role = this.resolveRole(user.email)
          }, error => {
            this.error = 'Member access assignments could not be loaded: ' + error.message
            this.memberRoles = {}
            // Keep hard-coded authorized accounts usable if the optional member_roles path is not readable.
            // Custom assignments fail closed to VIEW because they cannot be verified.
            this.role = this.resolveRole(user.email)
          })
        } else {
          this.memberRoles = {}
        }
        this.ready = true
      }, error => { this.error = error.message; this.user = null; this.role = 'VIEW'; this.memberRoles = {}; this.ready = true })
    },
    async login() { this.error = ''; try { await signInWithPopup(auth, googleProvider) } catch (error) { this.error = error.message; throw error } },
    async logout() { await signOut(auth); this.user = null; this.role = 'VIEW' }
  }
})