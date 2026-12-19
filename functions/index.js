const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { initializeApp } = require('firebase-admin/app')
const { getDatabase } = require('firebase-admin/database')
const logger = require('firebase-functions/logger')

initializeApp()
const database = getDatabase()
const REGION = 'asia-southeast1'
const TEAM_LEADERS = ['manoramasnif@gmail.com']
const PICKERS = ['aaltezzaofficial@gmail.com', 'picker2@gmail.com']
const memberKey = email => String(email || '').trim().toLowerCase().replace(/[.#$\[\]\\/]/g, ',')
const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100
const clean = value => String(value || '').trim()

exports.dispatchPicking = onCall({ region: REGION, maxInstances: 20, timeoutSeconds: 30 }, async request => {
  const email = clean(request.auth?.token?.email).toLowerCase()
  if (!email) throw new HttpsError('unauthenticated', 'Sign in with Google before dispatching.')
  let roleSnapshot
  try {
    roleSnapshot = await database.ref('member_roles/' + memberKey(email) + '/role').get()
  } catch (error) {
    logger.error('dispatchPicking: failed to read member role', { email, error: error?.stack || error?.message || String(error) })
    throw new HttpsError('unavailable', 'Unable to verify warehouse permissions. Check Firebase Realtime Database configuration and try again.')
  }
  const assignedRole = clean(roleSnapshot.val()).toUpperCase()
  const isTeamLeader = TEAM_LEADERS.includes(email) || assignedRole === 'TEAM LEADER'
  const canPick = isTeamLeader || PICKERS.includes(email) || assignedRole === 'PICKER'
  if (!canPick) throw new HttpsError('permission-denied', 'Your account is not authorized to dispatch materials.')

  const planId = clean(request.data?.planId)
  const qty = Number(request.data?.qty)
  const proofUrl = clean(request.data?.proofUrl)
  const note = clean(request.data?.note).toUpperCase().slice(0, 1000)
  if (!planId || planId.includes('/') || planId.includes('.') || planId.includes('#') || planId.includes('$') || planId.includes('[') || planId.includes(']')) {
    throw new HttpsError('invalid-argument', 'A valid Supply Plan ID is required.')
  }
  if (!Number.isFinite(qty) || qty <= 0 || round2(qty) !== qty) throw new HttpsError('invalid-argument', 'Dispatch quantity must be a positive number with up to two decimal places.')
  if (!proofUrl.startsWith('https://res.cloudinary.com/dvq2zaomo/')) throw new HttpsError('invalid-argument', 'A valid Cloudinary handover photo is required.')

  const transactionKey = database.ref('transactions').push().key
  const now = Date.now()
  let failureReason = 'Dispatch could not be committed. Refresh the data and try again.'
  let result
  try {
    result = await database.ref('/').transaction(root => {
    if (!root || !root.items || !root.supply_plans) {
      failureReason = 'Warehouse records are unavailable.'
      return
    }
    const plan = root.supply_plans[planId]
    if (!plan) {
      failureReason = 'Supply Plan was not found. Refresh the page.'
      return
    }
    const itemId = clean(plan.item_uid)
    const item = root.items[itemId]
    if (!item) {
      failureReason = 'The material record linked to this plan was not found.'
      return
    }
    const oldActual = Number(plan.qty_aktual ?? plan.qty_actual ?? 0)
    const planned = Number(plan.qty_plan || 0)
    if (!Number.isFinite(oldActual) || oldActual < 0 || !Number.isFinite(planned) || planned <= 0) {
      failureReason = 'Supply Plan quantities are invalid. Correct the plan before dispatching.'
      return
    }
    const oldRemaining = Number(plan.sisa_kurang ?? Math.max(0, planned - oldActual))
    if (['SELESAI', 'COMPLETED', 'DONE'].includes(String(plan.status || '').toUpperCase()) || oldRemaining <= 0) {
      failureReason = 'This Supply Plan is already completed.'
      return
    }
    const stock = Number(item.stok || 0)
    if (!Number.isFinite(stock) || stock < qty) {
      failureReason = 'Insufficient stock. Available: ' + (Number.isFinite(stock) ? stock : 0) + ' ' + clean(item.uom)
      return
    }
    const newActual = round2(oldActual + qty)
    const remaining = Math.max(0, round2(planned - newActual))
    const excess = Math.max(0, round2(newActual - planned))
    const nextStock = round2(stock - qty)
    const status = newActual >= planned ? 'SELESAI' : 'PARTIAL'
    const destination = clean(plan.destination).toUpperCase()
    let balanceKey = destination + '__' + itemId
    for (const [key, value] of Object.entries(root.balances || {})) {
      const [keyDestination, keyItem] = key.split('__')
      const valueDestination = clean(value && typeof value === 'object' ? value.destination : keyDestination).toUpperCase()
      if (keyItem === itemId && valueDestination === destination) {
        balanceKey = key
        break
      }
    }
    const nextBalance = remaining > 0 ? remaining : excess > 0 ? -excess : 0
    const next = JSON.parse(JSON.stringify(root))
    next.items[itemId].stok = nextStock
    next.supply_plans[planId].qty_aktual = newActual
    next.supply_plans[planId].qty_actual = newActual
    next.supply_plans[planId].sisa_kurang = remaining
    next.supply_plans[planId].lebih_kirim = excess
    next.supply_plans[planId].status = status
    if (!next.balances) next.balances = {}
    if (nextBalance === 0) delete next.balances[balanceKey]
    else next.balances[balanceKey] = {
      net_balance: nextBalance,
      tipe: nextBalance > 0 ? 'KURANG' : 'LEBIH',
      ref_nota_terakhir: clean(plan.work_no).toUpperCase(),
      updated_at: now
    }
    if (!next.transactions) next.transactions = {}
    next.transactions[transactionKey] = {
      type: 'PICKING_ACTUAL',
      timestamp: now,
      work_no: plan.work_no || '',
      plan_id: planId,
      destination: destination === 'FG' ? 'FINISH GOODS' : plan.destination,
      item_uid: itemId,
      material_no: item.material_no || '',
      foto_url: item.foto_url || '',
      proof_url: proofUrl,
      qty,
      stock_before: stock,
      stock_after: nextStock,
      reference: plan.work_no || '',
      uom: item.uom || '',
      status_after: status,
      note,
      operator: clean(request.auth.token.name || email)
    }
    return next
    }, undefined, false)
  } catch (error) {
    logger.error('dispatchPicking: Realtime Database transaction failed', { planId, email, error: error?.stack || error?.message || String(error) })
    throw new HttpsError('unavailable', 'Warehouse database transaction failed. Check the Cloud Functions logs for dispatchPicking.')
  }

  if (!result.committed) throw new HttpsError('failed-precondition', failureReason)
  const finalRoot = result.snapshot.val() || {}
  const finalPlan = finalRoot.supply_plans?.[planId] || {}
  const finalItem = finalRoot.items?.[finalPlan.item_uid] || {}
  return {
    success: true,
    status: finalPlan.status,
    stock: finalItem.stok,
    actual: finalPlan.qty_aktual,
    remaining: finalPlan.sisa_kurang,
    transactionId: transactionKey
  }
})
