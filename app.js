const API_URL = 'https://script.google.com/macros/s/AKfycbyLtYrFHcWqHOHYC3WdnzF3XAziWIVsDJwXedicYhGPWehcsC7VG4XrxG5ITlJbuw/exec';

let currentUser = null;
let allTickets = [];
let equipmentList = [];
let usersList = [];

document.addEventListener('DOMContentLoaded', () => {
  loadUsersDropdown();
  const savedUser = localStorage.getItem('fixit_user');
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    showApp();
    registerPushUser(currentUser.STAFFID, currentUser.ROLE);
  }
});

// ================= LOGIN DROPDOWN =================
async function loadUsersDropdown() {
  const select = document.getElementById('loginStaff');
  try {
    const res = await fetch(`${API_URL}?action=getUsersList`);
    const json = await res.json();
    if (json.status === 'success' && json.data.length) {
      select.innerHTML = '<option value="">-- Select your name --</option>' +
        json.data.map(u => `<option value="${u.STAFFID}">${u.NAME} (${u.STAFFID})</option>`).join('');
    } else {
      select.innerHTML = '<option value="">No users found</option>';
    }
  } catch (err) {
    select.innerHTML = '<option value="">Error loading staff list</option>';
  }
}

// ================= AUTH =================
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('loginBtn');
  const errEl = document.getElementById('loginError');
  errEl.textContent = '';
  btn.textContent = 'Signing in...';
  btn.disabled = true;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'login',
        staffId: document.getElementById('loginStaff').value,
        pin: document.getElementById('loginPin').value
      })
    });
    const json = await res.json();
    if (json.status === 'success') {
      currentUser = json.user;
      localStorage.setItem('fixit_user', JSON.stringify(currentUser));
      document.getElementById('loginForm').reset();
      showApp();
      registerPushUser(currentUser.STAFFID, currentUser.ROLE);
    } else {
      errEl.textContent = json.message || 'Login failed.';
    }
  } catch (err) {
    errEl.textContent = 'Connection error. Check your API_URL.';
  } finally {
    btn.textContent = 'Sign In';
    btn.disabled = false;
  }
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  unregisterPushUser();
  localStorage.removeItem('fixit_user');
  currentUser = null;
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('loginView').classList.remove('hidden');
});

function showApp() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  document.getElementById('welcomeUser').textContent = `${currentUser.NAME} (${currentUser.STAFFID})`;
  document.getElementById('roleBadge').textContent = currentUser.ROLE;

  const isAdmin = String(currentUser.ROLE).toLowerCase() === 'admin';
  document.getElementById('adminView').classList.toggle('hidden', !isAdmin);
  document.getElementById('userView').classList.toggle('hidden', isAdmin);

  // Instant load from cache (Instagram-style)
  const cachedEq = localStorage.getItem(`fixit_eq_${currentUser.STAFFID}`);
  if (cachedEq) {
    equipmentList = JSON.parse(cachedEq);
    if (isAdmin) renderAdminEquipment();
    else renderUserEquipmentDropdown();
  }

  const cachedTickets = localStorage.getItem(`fixit_tickets_${currentUser.STAFFID}`);
  if (cachedTickets) {
    allTickets = JSON.parse(cachedTickets);
    if (isAdmin) {
      renderAdminTickets();
      renderAdminEquipment();
    } else {
      renderUserTickets();
    }
  }

  // Silently fetch fresh data in the background
  loadEquipment();
  loadTickets();
  if (isAdmin) loadAdminUsers();
}

// ================= ADMIN TABS =================
function switchAdminTab(tabId, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(tabId).classList.remove('hidden');
  btn.classList.add('active');
}

// ================= EQUIPMENT =================
async function loadEquipment() {
  const isAdmin = String(currentUser.ROLE).toLowerCase() === 'admin';
  const url = isAdmin
    ? `${API_URL}?action=getEquipment`
    : `${API_URL}?action=getEquipment&staffId=${encodeURIComponent(currentUser.STAFFID)}`;

  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.status === 'success') {
      equipmentList = json.data;
      localStorage.setItem(`fixit_eq_${currentUser.STAFFID}`, JSON.stringify(equipmentList)); // <-- ADD THIS
      if (isAdmin) renderAdminEquipment();
      else renderUserEquipmentDropdown();
    }
  } catch (err) {
    console.error('Equipment load error:', err);
  }
}

function renderUserEquipmentDropdown() {
  const select = document.getElementById('equipmentSelect');
  const myEquipment = equipmentList.filter(
    eq => String(eq.STAFFID).trim().toUpperCase() === String(currentUser.STAFFID).trim().toUpperCase() &&
          String(eq.STATUS || 'Active').trim().toLowerCase() !== 'inactive'
  );

  if (!myEquipment.length) {
    select.innerHTML = '<option value="">No active equipment assigned to your Staff ID</option>';
    return;
  }
  select.innerHTML = '<option value="">-- Select your equipment --</option>' +
    myEquipment.map(eq =>
      `<option value="${eq.ASSETTAG}" data-model="${eq.MODEL || eq.TYPE || ''}">${eq.ASSETTAG} — ${eq.MODEL || eq.TYPE} (${eq.BUILDING || ''} ${eq.LOCATION || ''})</option>`
    ).join('');
}

document.getElementById('equipmentSelect').addEventListener('change', (e) => {
  const selected = e.target.options[e.target.selectedIndex];
  document.getElementById('assetTag').value = e.target.value || '';
  document.getElementById('model').value = e.target.value ? (selected.dataset.model || '') : '';
});

function renderAdminEquipment() {
  const search = (document.getElementById('eqSearchInput').value || '').toLowerCase();
  const filtered = equipmentList.filter(eq => {
    const user = usersList.find(u => String(u.STAFFID).trim().toUpperCase() === String(eq.STAFFID || '').trim().toUpperCase());
    const staffName = user ? user.NAME : '';
    const text = `${eq.ASSETTAG} ${eq.REGISTRATIONNO} ${eq.STAFFID} ${staffName} ${eq.TYPE} ${eq.MODEL} ${eq.SERIALNO} ${eq.BUILDING} ${eq.LOCATION} ${eq.HAKMILIK} ${eq.STATUS || 'Active'}`.toLowerCase();
    return text.includes(search);
  });

  const tbody = document.getElementById('adminEquipmentBody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted center">No equipment found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(eq => {
    const count = allTickets.filter(t => String(t.ASSETTAG) === String(eq.ASSETTAG)).length;
    const isInactive = String(eq.STATUS || 'Active').trim().toLowerCase() === 'inactive';

    const user = usersList.find(u => String(u.STAFFID).trim().toUpperCase() === String(eq.STAFFID || '').trim().toUpperCase());
    const staffDisplay = eq.STAFFID
      ? (user ? `<strong>${user.NAME}</strong><br><span class="muted">${eq.STAFFID}</span>` : `${eq.STAFFID}`)
      : '<span class="muted">Unassigned</span>';

    return `
      <tr style="${isInactive ? 'opacity:0.55;' : ''}">
        <td>
          <strong>${eq.ASSETTAG}</strong>
          ${isInactive ? '<br><span class="badge status-closed">Inactive</span>' : ''}
        </td>
        <td><strong>${eq.MODEL || '-'}</strong><br><span class="muted">${eq.TYPE || ''}</span></td>
        <td>${eq.SERIALNO || '-'}</td>
        <td>${staffDisplay}</td>
        <td class="center">
          <button class="btn btn-outline sm" onclick="openHistoryModal('${eq.ASSETTAG}')">History (${count})</button>
        </td>
        <td class="center">
          <button class="btn btn-outline sm" onclick="openEditEquipmentModal('${eq.ASSETTAG}')">Edit</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ================= TICKETS =================
async function loadTickets() {
  const isAdmin = String(currentUser.ROLE).toLowerCase() === 'admin';
  const url = isAdmin
    ? `${API_URL}?action=getTickets`
    : `${API_URL}?action=getTickets&staffId=${encodeURIComponent(currentUser.STAFFID)}`;

  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.status === 'success') {
      allTickets = json.data;
      localStorage.setItem(`fixit_tickets_${currentUser.STAFFID}`, JSON.stringify(allTickets)); // <-- ADD THIS
      if (isAdmin) {
        renderAdminTickets();
        renderAdminEquipment(); // refresh repair counts
      } else {
        renderUserTickets();
      }
    }
  } catch (err) {
    console.error('Ticket load error:', err);
  }
}

function statusClass(status) {
  return 'status-' + String(status || 'open').toLowerCase().replace(/\s+/g, '-');
}

function renderUserTickets() {
  const container = document.getElementById('userTicketsList');
  if (!allTickets.length) {
    container.innerHTML = '<p class="muted">You have not submitted any reports yet.</p>';
    return;
  }
  container.innerHTML = allTickets.map(t => `
    <div class="ticket-item">
      <div class="ticket-top">
        <span class="ticket-id">${t.TICKETID}</span>
        <span class="badge ${statusClass(t.STATUS)}">${t.STATUS}</span>
      </div>
      <div><strong>${t.MODEL}</strong> <span class="muted">(${t.ASSETTAG})</span></div>
      <div class="muted" style="font-size:0.8rem;margin:2px 0 6px;">${t.TIMESTAMP} • Urgency: ${t.URGENCY}</div>
      <p style="font-size:0.9rem;">${t.ISSUEDETAIL}</p>
      ${t.ADMINNOTE ? `<div class="ticket-note"><strong>IT Note:</strong> ${t.ADMINNOTE}</div>` : ''}
    </div>
  `).join('');
}

document.getElementById('ticketForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('submitTicketBtn');
  const statusEl = document.getElementById('ticketStatus');
  btn.disabled = true; btn.textContent = 'Submitting...'; statusEl.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'createTicket',
        staffId: currentUser.STAFFID,
        assetTag: document.getElementById('assetTag').value.trim(),
        model: document.getElementById('model').value.trim(),
        urgency: document.getElementById('urgency').value,
        issueDetail: document.getElementById('issueDetail').value.trim()
      })
    });
    const json = await res.json();
    if (json.status === 'success') {
      statusEl.textContent = `Submitted! Ticket ID: ${json.ticketId}`;
      document.getElementById('ticketForm').reset();
      loadTickets();
    } else {
      statusEl.textContent = json.message || 'Failed to submit.';
    }
  } catch (err) {
    statusEl.textContent = 'Error submitting report.';
  } finally {
    btn.disabled = false; btn.textContent = 'Submit Report';
  }
});

function renderAdminTickets() {
  document.getElementById('statTotal').textContent = allTickets.length;
  document.getElementById('statOpen').textContent = allTickets.filter(t => t.STATUS === 'Open').length;
  document.getElementById('statProgress').textContent = allTickets.filter(t => t.STATUS === 'In Progress').length;
  document.getElementById('statResolved').textContent = allTickets.filter(t => t.STATUS === 'Resolved').length;

  const filterStatus = document.getElementById('filterStatus').value;
  const search = (document.getElementById('searchInput').value || '').toLowerCase();
  const filtered = allTickets.filter(t => {
    const user = usersList.find(
      u => String(u.STAFFID).trim().toUpperCase() === String(t.STAFFID || '').trim().toUpperCase()
    );
    const reporterName = user ? user.NAME : '';
    const matchStatus = filterStatus === 'All' || t.STATUS === filterStatus;
    const text = `${t.TICKETID} ${t.STAFFID} ${reporterName} ${t.MODEL} ${t.ASSETTAG} ${t.ISSUEDETAIL}`.toLowerCase();
    return matchStatus && text.includes(search);
  });

  const tbody = document.getElementById('adminTicketsBody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="muted center">No matching tickets found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(t => {
    const user = usersList.find(
      u => String(u.STAFFID).trim().toUpperCase() === String(t.STAFFID || '').trim().toUpperCase()
    );
    const reporterDisplay = t.STAFFID
      ? (user ? `<strong>${user.NAME}</strong><br><span class="muted">${t.STAFFID}</span>` : `${t.STAFFID}`)
      : '<span class="muted">-</span>';

    return `
      <tr>
        <td><strong>${t.TICKETID}</strong></td>
        <td class="muted">${t.TIMESTAMP}</td>
        <td>${reporterDisplay}</td>
        <td><strong>${t.MODEL}</strong><br><span class="muted">${t.ASSETTAG || '-'}</span></td>
        <td class="urg-${String(t.URGENCY).toLowerCase()}">${t.URGENCY}</td>
        <td style="max-width:220px;">${t.ISSUEDETAIL}</td>
        <td><span class="badge ${statusClass(t.STATUS)}">${t.STATUS}</span></td>
        <td><button class="btn btn-outline sm" onclick="openModal('${t.TICKETID}')">Update</button></td>
      </tr>
    `;
  }).join('');
}

// ================= ADMIN: MANAGE USERS =================
async function loadAdminUsers() {
  const res = await fetch(`${API_URL}?action=getUsersList&includeInactive=true`);
  const json = await res.json();
  const tbody = document.getElementById('adminUsersBody');
  if (json.status === 'success' && json.data.length) {
    // Only keep Active users in usersList so Assign dropdown won't suggest deactivated staff
    usersList = json.data.filter(u => String(u.STATUS || 'Active').trim().toLowerCase() !== 'inactive');

    tbody.innerHTML = json.data.map(u => {
      const isInactive = String(u.STATUS || 'Active').trim().toLowerCase() === 'inactive';
      const nextStatus = isInactive ? 'Active' : 'Inactive';
      return `
        <tr style="${isInactive ? 'opacity:0.55;' : ''}">
          <td><strong>${u.STAFFID}</strong></td>
          <td>${u.NAME}</td>
          <td>${u.ROLE}</td>
          <td>${u.EMAIL || '-'}</td>
          <td><span class="badge ${isInactive ? 'status-closed' : 'status-resolved'}">${isInactive ? 'Inactive' : 'Active'}</span></td>
          <td>
            <button class="btn btn-outline sm" onclick="toggleUserStatus('${u.STAFFID}', '${nextStatus}')">
              ${isInactive ? 'Activate' : 'Deactivate'}
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }
}

document.getElementById('addUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveUserBtn');
  const msg = document.getElementById('addUserMsg');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  msg.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'addUser',
        name: document.getElementById('newUserName').value.trim(),
        role: document.getElementById('newUserRole').value,
        email: document.getElementById('newUserEmail').value.trim()
      })
    });
    const json = await res.json();
    msg.textContent = json.message;
    if (json.status === 'success') {
      loadAdminUsers();
      loadUsersDropdown();
      setTimeout(() => closeModal('addUserModal'), 1500);
    }
  } catch (err) {
    msg.textContent = 'Error adding user.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add User';
  }
});

// ================= MODALS =================
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

function openModal(ticketId) {
  const t = allTickets.find(item => item.TICKETID === ticketId);
  if (!t) return;
  document.getElementById('editTicketId').value = t.TICKETID;
  document.getElementById('modalTicketId').textContent = `Update ${t.TICKETID}`;
  document.getElementById('modalIssuePreview').innerHTML = `<strong>${t.MODEL}</strong> (${t.ASSETTAG}) — <em>${t.ISSUEDETAIL}</em>`;
  document.getElementById('editStatus').value = t.STATUS || 'Open';
  document.getElementById('editAdminNote').value = t.ADMINNOTE || '';
  document.getElementById('updateModal').classList.remove('hidden');
}

document.getElementById('updateTicketForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveUpdateBtn');
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'updateTicket',
        ticketId: document.getElementById('editTicketId').value,
        status: document.getElementById('editStatus').value,
        adminNote: document.getElementById('editAdminNote').value.trim()
      })
    });
    const json = await res.json();
    if (json.status === 'success') { closeModal('updateModal'); loadTickets(); }
    else alert(json.message || 'Update failed.');
  } finally {
    btn.disabled = false; btn.textContent = 'Save Changes';
  }
});

function openHistoryModal(assetTag) {
  const eq = equipmentList.find(item => String(item.ASSETTAG) === String(assetTag));
  document.getElementById('historyTitle').textContent = `History: ${assetTag}` + (eq ? ` — ${eq.MODEL}` : '');
  const history = allTickets.filter(t => String(t.ASSETTAG) === String(assetTag));
  const list = document.getElementById('historyList');

  if (!history.length) {
    list.innerHTML = '<p class="muted">No repair history for this equipment.</p>';
  } else {
    list.innerHTML = history.map(t => `
      <div class="ticket-item">
        <div class="ticket-top">
          <span class="ticket-id">${t.TICKETID}</span>
          <span class="badge ${statusClass(t.STATUS)}">${t.STATUS}</span>
        </div>
        <div class="muted" style="font-size:0.8rem;">Reported: ${t.TIMESTAMP} by ${t.STAFFID} ${t.RESOLVEDATE ? `• Resolved: ${t.RESOLVEDATE}` : ''}</div>
        <p style="font-size:0.9rem;margin-top:4px;">${t.ISSUEDETAIL}</p>
        ${t.ADMINNOTE ? `<div class="ticket-note"><strong>IT Note:</strong> ${t.ADMINNOTE}</div>` : ''}
      </div>
    `).join('');
  }
  document.getElementById('historyModal').classList.remove('hidden');
}

function openPinModal() {
  document.getElementById('changePinForm').reset();
  document.getElementById('pinMsg').textContent = '';
  document.getElementById('pinModal').classList.remove('hidden');
}

document.getElementById('changePinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('savePinBtn');
  const msg = document.getElementById('pinMsg');
  btn.disabled = true; msg.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'changePin',
        staffId: currentUser.STAFFID,
        oldPin: document.getElementById('oldPin').value.trim(),
        newPin: document.getElementById('newPinInput').value.trim()
      })
    });
    const json = await res.json();
    msg.textContent = json.message;
    if (json.status === 'success') setTimeout(() => closeModal('pinModal'), 900);
  } finally {
    btn.disabled = false;
  }
});

// ================= ADMIN: ADD EQUIPMENT =================
function openAddEquipmentModal() {
  document.getElementById('addEquipmentForm').reset();
  document.getElementById('eqStaffId').value = '';
  document.getElementById('eqStaffSearch').value = '';
  document.getElementById('eqStaffDropdown').classList.add('hidden');
  document.getElementById('addEqMsg').textContent = '';
  document.getElementById('addEquipmentModal').classList.remove('hidden');
}

// Live search + click-to-select for Assigned Staff
const eqStaffSearch = document.getElementById('eqStaffSearch');
const eqStaffDropdown = document.getElementById('eqStaffDropdown');
const eqStaffIdInput = document.getElementById('eqStaffId');

function renderStaffSearchOptions(query = '') {
  const q = query.toLowerCase();
  const filtered = usersList.filter(u =>
    `${u.NAME} ${u.STAFFID}`.toLowerCase().includes(q)
  );

  let html = `<div class="search-option" data-id="" data-label="">-- Unassigned (Shared / Pool) --</div>`;
  html += filtered.map(u => `
    <div class="search-option" data-id="${u.STAFFID}" data-label="${u.NAME} (${u.STAFFID})">
      <strong>${u.NAME}</strong><br><small>${u.STAFFID}</small>
    </div>
  `).join('');

  eqStaffDropdown.innerHTML = html;
  eqStaffDropdown.classList.remove('hidden');
}

eqStaffSearch.addEventListener('focus', () => renderStaffSearchOptions(eqStaffSearch.value));
eqStaffSearch.addEventListener('input', () => {
  eqStaffIdInput.value = ''; // clear hidden ID until user clicks a match
  renderStaffSearchOptions(eqStaffSearch.value);
});

eqStaffDropdown.addEventListener('click', (e) => {
  const option = e.target.closest('.search-option');
  if (!option) return;
  eqStaffIdInput.value = option.dataset.id;      // stores STAFFID for Code.gs
  eqStaffSearch.value = option.dataset.label;    // shows Name (STAFFID) to admin
  eqStaffDropdown.classList.add('hidden');
});

// Close dropdown when clicking outside
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-select-wrap')) {
    eqStaffDropdown.classList.add('hidden');
  }
});

document.getElementById('addEquipmentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveEqBtn');
  const msg = document.getElementById('addEqMsg');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  msg.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'addEquipment',
        building: document.getElementById('eqBuilding').value.trim(),
        location: document.getElementById('eqLocation').value.trim(),
        registrationNo: document.getElementById('eqRegNo').value.trim(),
        staffId: document.getElementById('eqStaffId').value.trim(),
        type: document.getElementById('eqType').value.trim(),
        model: document.getElementById('eqModel').value.trim(),
        serialNo: document.getElementById('eqSerialNo').value.trim(),
        hakMilik: document.getElementById('eqHakMilik').value
      })
    });
    const json = await res.json();
    msg.textContent = json.message;
    if (json.status === 'success') {
      loadEquipment();
      setTimeout(() => closeModal('addEquipmentModal'), 1200);
    }
  } catch (err) {
    msg.textContent = 'Error adding equipment.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add Equipment';
  }
});

// ================= ADMIN: ASSIGN / REASSIGN EQUIPMENT =================
function openAssignModal(assetTag) {
  const eq = equipmentList.find(item => String(item.ASSETTAG) === String(assetTag));
  if (!eq) return;

  document.getElementById('assignAssetTag').value = eq.ASSETTAG;
  document.getElementById('assignTitle').textContent = `Assign ${eq.ASSETTAG}`;
  document.getElementById('assignPreview').innerHTML =
    `<strong>${eq.MODEL || eq.TYPE}</strong> • Currently assigned to: <strong>${eq.STAFFID || 'Unassigned'}</strong>`;

  // Populate dropdown with all staff
  const select = document.getElementById('assignStaffSelect');
  select.innerHTML = '<option value="">-- Unassigned (Shared / Pool) --</option>' +
    usersList.map(u => `<option value="${u.STAFFID}">${u.NAME} (${u.STAFFID})</option>`).join('');
  select.value = eq.STAFFID || '';

  document.getElementById('assignBuilding').value = eq.BUILDING || '';
  document.getElementById('assignLocation').value = eq.LOCATION || '';
  document.getElementById('assignMsg').textContent = '';

  document.getElementById('assignModal').classList.remove('hidden');
}

document.getElementById('assignForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveAssignBtn');
  const msg = document.getElementById('assignMsg');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  msg.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'assignEquipment',
        assetTag: document.getElementById('assignAssetTag').value,
        staffId: document.getElementById('assignStaffSelect').value,
        building: document.getElementById('assignBuilding').value.trim(),
        location: document.getElementById('assignLocation').value.trim()
      })
    });
    const json = await res.json();
    msg.textContent = json.message;
    if (json.status === 'success') {
      loadEquipment();
      setTimeout(() => closeModal('assignModal'), 800);
    }
  } catch (err) {
    msg.textContent = 'Error updating assignment.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Assignment';
  }
});

// ================= ADMIN: DEACTIVATE / ACTIVATE =================
async function toggleUserStatus(staffId, newStatus) {
  if (!confirm(`Set user ${staffId} to ${newStatus}?`)) return;
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'toggleUserStatus', staffId, status: newStatus })
    });
    const json = await res.json();
    if (json.status === 'success') {
      loadAdminUsers();
      loadUsersDropdown();
    } else {
      alert(json.message);
    }
  } catch (err) {
    alert('Error updating user status.');
  }
}

async function toggleEquipmentStatus(assetTag, newStatus) {
  if (!confirm(`Set equipment ${assetTag} to ${newStatus}?`)) return;
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'toggleEquipmentStatus', assetTag, status: newStatus })
    });
    const json = await res.json();
    if (json.status === 'success') {
      loadEquipment();
    } else {
      alert(json.message);
    }
  } catch (err) {
    alert('Error updating equipment status.');
  }
}

// ================= ADMIN: EDIT EQUIPMENT (ALL DETAILS + STATUS) =================
function openEditEquipmentModal(assetTag) {
  const eq = equipmentList.find(item => String(item.ASSETTAG) === String(assetTag));
  if (!eq) return;

  document.getElementById('editEqAssetTag').value = eq.ASSETTAG;
  document.getElementById('editEqTitle').textContent = `Edit ${eq.ASSETTAG}`;
  document.getElementById('editEqBuilding').value = eq.BUILDING || '';
  document.getElementById('editEqLocation').value = eq.LOCATION || '';
  document.getElementById('editEqType').value = eq.TYPE || '';
  document.getElementById('editEqModel').value = eq.MODEL || '';
  document.getElementById('editEqRegNo').value = eq.REGISTRATIONNO || '';
  document.getElementById('editEqSerialNo').value = eq.SERIALNO || '';
  document.getElementById('editEqHakMilik').value = eq.HAKMILIK || 'KERAJAAN';
  document.getElementById('editEqStatus').value =
    String(eq.STATUS || 'Active').trim().toLowerCase() === 'inactive' ? 'Inactive' : 'Active';

  // Populate staff dropdown
  const select = document.getElementById('editEqStaffSelect');
  select.innerHTML = '<option value="">-- Unassigned (Shared / Pool) --</option>' +
    usersList.map(u => `<option value="${u.STAFFID}">${u.NAME} (${u.STAFFID})</option>`).join('');
  select.value = eq.STAFFID || '';

  document.getElementById('editEqMsg').textContent = '';
  document.getElementById('editEquipmentModal').classList.remove('hidden');
}

document.getElementById('editEquipmentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveEditEqBtn');
  const msg = document.getElementById('editEqMsg');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  msg.textContent = '';

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'updateEquipment',
        assetTag: document.getElementById('editEqAssetTag').value,
        building: document.getElementById('editEqBuilding').value,
        location: document.getElementById('editEqLocation').value.trim(),
        type: document.getElementById('editEqType').value,
        model: document.getElementById('editEqModel').value.trim(),
        registrationNo: document.getElementById('editEqRegNo').value.trim(),
        serialNo: document.getElementById('editEqSerialNo').value.trim(),
        staffId: document.getElementById('editEqStaffSelect').value,
        hakMilik: document.getElementById('editEqHakMilik').value,
        status: document.getElementById('editEqStatus').value
      })
    });
    const json = await res.json();
    msg.textContent = json.message;
    if (json.status === 'success') {
      loadEquipment();
      setTimeout(() => closeModal('editEquipmentModal'), 900);
    }
  } catch (err) {
    msg.textContent = 'Error updating equipment.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Changes';
  }
});

// ================= PROFILE DROPDOWN =================
function toggleProfileMenu(e) {
  e.stopPropagation();
  document.getElementById('profileDropdown').classList.toggle('hidden');
}

function openChangePinFromMenu() {
  document.getElementById('profileDropdown').classList.add('hidden');
  openPinModal();
}

// Close profile menu when clicking anywhere outside
document.addEventListener('click', (e) => {
  if (!e.target.closest('.profile-menu-wrap')) {
    const menu = document.getElementById('profileDropdown');
    if (menu) menu.classList.add('hidden');
  }
});

function registerPushUser(staffId, role) {
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  OneSignalDeferred.push(async function(OneSignal) {
    await OneSignal.Notifications.requestPermission();
    await OneSignal.login(String(staffId));
    await OneSignal.User.addTag("role", role);
  });
}

function unregisterPushUser() {
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  OneSignalDeferred.push(async function(OneSignal) {
    await OneSignal.logout();
  });
}

// ================= AUTO-REFRESH (REAL-TIME FEEL) =================
// 1. Refresh every 15 seconds while the app is open and visible
setInterval(() => {
  if (currentUser && document.visibilityState === 'visible') {
    loadTickets();
  }
}, 15000);

// 2. Refresh immediately when switching back to the app / tapping a notification
document.addEventListener('visibilitychange', () => {
  if (currentUser && document.visibilityState === 'visible') {
    loadTickets();
  }
});
