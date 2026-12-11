/* =====================================================================
   CareDesk "database" layer (localStorage).
   Every table has a tenant_id. Use CD.db.query(table, tenantId) to
   read ONLY that tenant's rows. Every request must pass the tenant id.
   ===================================================================== */
(function () {
  const KEY = 'caredesk_db_v1';

  const empty = () => ({
    tenants: [],        // id, name, owner_id, status, created_at
    users: [],          // id, tenant_id (null for super admin), name, email, password_hash, salt, role
    plans: [],          // id, name, price_pkr, interval_days
    subscriptions: [],  // id, tenant_id, plan_id, status(active|expired|unpaid), starts_at, ends_at
    payments: [],       // id, tenant_id, amount_pkr, method, reference, status(pending|approved|rejected), created_at
    doctors: [],        // id, tenant_id, name, specialty, phone, fee
    timings: [],        // id, tenant_id, doctor_id, day, start, end, slot_minutes, max_tokens
    patients: [],       // id, tenant_id, user_id(nullable), name, phone, age, gender
    appointments: [],   // id, tenant_id, doctor_id, patient_id, date, time, token, status, notes, created_at
    reminders: [],      // id, tenant_id, appointment_id, message, remind_at
    contacts: []        // id, name, email, phone, message, created_at  (public, no tenant)
  });

  let data = null;

  function load() {
    if (data) return data;
    try {
      const raw = localStorage.getItem(KEY);
      data = raw ? Object.assign(empty(), JSON.parse(raw)) : empty();
    } catch (e) {
      data = empty();
    }
    return data;
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function nextId(table) {
    const rows = load()[table];
    return rows.length ? Math.max(...rows.map(r => r.id)) + 1 : 1;
  }

  const db = {
    /** Read rows of a table. If tenantId is given, only that tenant's rows. */
    query(table, tenantId, filter) {
      let rows = load()[table] || [];
      if (tenantId !== undefined && tenantId !== null) {
        rows = rows.filter(r => r.tenant_id === tenantId);
      }
      if (filter) rows = rows.filter(filter);
      return rows.map(r => ({ ...r }));
    },
    /** Find a single row by id, scoped to tenant. */
    find(table, id, tenantId) {
      const row = (load()[table] || []).find(r => r.id === id);
      if (!row) return null;
      if (tenantId !== undefined && tenantId !== null && row.tenant_id !== tenantId) return null;
      return { ...row };
    },
    /** Insert a row. tenant_id is forced from the session, never trusted from the form. */
    insert(table, row, tenantId) {
      const d = load();
      const newRow = { ...row, id: nextId(table), created_at: new Date().toISOString() };
      if (tenantId !== undefined) newRow.tenant_id = tenantId;
      d[table].push(newRow);
      save();
      return { ...newRow };
    },
    /** Update a row, only if it belongs to the tenant. */
    update(table, id, changes, tenantId) {
      const d = load();
      const row = d[table].find(r => r.id === id);
      if (!row) return false;
      if (tenantId !== undefined && tenantId !== null && row.tenant_id !== tenantId) return false;
      Object.assign(row, changes);
      save();
      return true;
    },
    /** Delete a row, only if it belongs to the tenant. */
    remove(table, id, tenantId) {
      const d = load();
      const before = d[table].length;
      d[table] = d[table].filter(r => !(r.id === id && (tenantId == null || r.tenant_id === tenantId)));
      save();
      return d[table].length < before;
    },
    /** Remove all rows of tenant in every tenant table (used when a tenant is deleted). */
    purgeTenant(tenantId) {
      const d = load();
      ['doctors','timings','patients','appointments','reminders','payments','subscriptions'].forEach(t => {
        d[t] = d[t].filter(r => r.tenant_id !== tenantId);
      });
      save();
    },
    raw() { return load(); },
    reset() { localStorage.removeItem(KEY); data = null; load(); save(); },
    save
  };

  // Seed demo data (super admin, plans, demo clinic) on first run.
  function seed() {
    const d = load();
    if (d.users.length) return;
    const CD = window.CD;
    // Plans
    d.plans.push({ id: 1, name: 'Clinic Monthly', price_pkr: 6000, interval_days: 30 });
    // Super admin (tenant_id null)
    const adminSalt = CD.randomSalt();
    d.users.push({
      id: 1, tenant_id: null, name: 'Super Admin', email: 'admin@codeaibc.local',
      salt: adminSalt, password_hash: CD.hashSync('Admin@123', adminSalt), role: 'superadmin', created_at: new Date().toISOString()
    });
    // Demo tenant with doctor, receptionist, patient users
    const demoSalt = CD.randomSalt();
    d.tenants.push({ id: 1, name: 'Demo Clinic', owner_id: 2, status: 'active', created_at: new Date().toISOString() });
    d.users.push({ id: 2, tenant_id: 1, name: 'Dr. Owner', email: 'owner@demo.pk', salt: demoSalt, password_hash: CD.hashSync('Demo@1234', demoSalt), role: 'doctor', created_at: new Date().toISOString() });
    d.users.push({ id: 3, tenant_id: 1, name: 'Reception Staff', email: 'reception@demo.pk', salt: demoSalt, password_hash: CD.hashSync('Demo@1234', demoSalt), role: 'receptionist', created_at: new Date().toISOString() });
    d.users.push({ id: 4, tenant_id: 1, name: 'Ahmed Khan', email: 'patient@demo.pk', salt: demoSalt, password_hash: CD.hashSync('Demo@1234', demoSalt), role: 'patient', created_at: new Date().toISOString() });
    const today = CD.today();
    const end = new Date(); end.setDate(end.getDate() + 30);
    d.subscriptions.push({ id: 1, tenant_id: 1, plan_id: 1, status: 'active', starts_at: today, ends_at: end.toISOString().slice(0,10), created_at: new Date().toISOString() });
    d.doctors.push({ id: 1, tenant_id: 1, name: 'Dr. Sana Malik', specialty: 'General Physician', phone: '0300-1111111', fee: 1500, created_at: new Date().toISOString() });
    d.doctors.push({ id: 2, tenant_id: 1, name: 'Dr. Usman Raza', specialty: 'Dermatologist', phone: '0321-2222222', fee: 2000, created_at: new Date().toISOString() });
    d.timings.push({ id: 1, tenant_id: 1, doctor_id: 1, day: 'Mon-Fri', start: '09:00', end: '13:00', slot_minutes: 15, max_tokens: 16, created_at: new Date().toISOString() });
    d.timings.push({ id: 2, tenant_id: 1, doctor_id: 2, day: 'Mon-Sat', start: '16:00', end: '20:00', slot_minutes: 20, max_tokens: 12, created_at: new Date().toISOString() });
    d.patients.push({ id: 1, tenant_id: 1, user_id: 4, name: 'Ahmed Khan', phone: '0333-3333333', age: 34, gender: 'Male', created_at: new Date().toISOString() });
    d.patients.push({ id: 2, tenant_id: 1, user_id: null, name: 'Sara Ali', phone: '0345-4444444', age: 28, gender: 'Female', created_at: new Date().toISOString() });
    d.patients.push({ id: 3, tenant_id: 1, user_id: null, name: 'Bilal Hussain', phone: '0312-5555555', age: 45, gender: 'Male', created_at: new Date().toISOString() });
    d.appointments.push({ id: 1, tenant_id: 1, doctor_id: 1, patient_id: 1, date: today, time: '09:00', token: 1, status: 'done', notes: 'Fever', created_at: new Date().toISOString() });
    d.appointments.push({ id: 2, tenant_id: 1, doctor_id: 1, patient_id: 2, date: today, time: '09:15', token: 2, status: 'booked', notes: 'Cough', created_at: new Date().toISOString() });
    d.appointments.push({ id: 3, tenant_id: 1, doctor_id: 1, patient_id: 3, date: today, time: '09:30', token: 3, status: 'booked', notes: '', created_at: new Date().toISOString() });
    d.reminders.push({ id: 1, tenant_id: 1, appointment_id: 2, message: 'Sara Ali visit at 09:15 with Dr. Sana Malik', remind_at: today, created_at: new Date().toISOString() });
    save();
  }

  db.seed = seed;
  window.CD = window.CD || {};
  window.CD.db = db;
  load();
  seed();
})();