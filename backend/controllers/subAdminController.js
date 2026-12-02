const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const { SubAdmin, Role } = require('../models/subAdminModel');
const { UserAudit } = require('../models/auditLogModel');
const { getEmployeeConnection, connectEmployeeDB } = require('../config/employeeDb');

// Helper: normalize assigned colleges array from array or single field
function normalizeAssignedCollegeIds(assignedColleges, assignedCollege, assignedBranch) {
  let ids = [];
  if (Array.isArray(assignedColleges)) {
    ids = assignedColleges
      .map((c) => (c && typeof c === 'object' ? c._id : c))
      .filter(Boolean);
  } else {
    const single = assignedCollege || assignedBranch;
    if (single) {
      ids = [typeof single === 'object' ? single._id : single].filter(Boolean);
    }
  }
  return [...new Set(ids.map((id) => String(id)))];
}

// Helper: resolve primary college & full colleges list consistently
function resolveUserColleges(doc) {
  if (!doc) return { primaryCollege: null, collegesList: [] };
  const legacyCollege = doc.assignedCollege || doc.assignedBranch || null;
  const rawList = Array.isArray(doc.assignedColleges) && doc.assignedColleges.length > 0
    ? doc.assignedColleges
    : (legacyCollege ? [legacyCollege] : []);
  const collegesList = rawList.filter(Boolean);
  const primaryCollege = collegesList[0] || legacyCollege || null;
  return { primaryCollege, collegesList };
}

// Helper: resolve HRMS employee name/empNo using case-insensitive match
async function findHrmsEmployeeByKey(conn, rawKey) {
  if (!conn || !rawKey) return null;
  const searchKey = String(rawKey).trim();
  if (!searchKey) return null;
  const escaped = searchKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const orConditions = [
    { emp_no: searchKey },
    { emp_no: { $regex: `^${escaped}$`, $options: 'i' } },
    { employee_name: { $regex: `^${escaped}$`, $options: 'i' } },
    { name: { $regex: `^${escaped}$`, $options: 'i' } },
    { full_name: { $regex: `^${escaped}$`, $options: 'i' } },
    { 'dynamicFields.employee_name': { $regex: `^${escaped}$`, $options: 'i' } },
  ];
  if (/^\d+$/.test(searchKey)) {
    orConditions.push({ emp_no: Number(searchKey) });
  }
  const emp = await conn.collection('employees').findOne(
    { $or: orConditions },
    { projection: { employee_name: 1, name: 1, full_name: 1, emp_no: 1, empNo: 1, dynamicFields: 1 } }
  );
  if (!emp) return null;
  return {
    employeeName: emp.employee_name || emp.name || emp.full_name || emp.dynamicFields?.employee_name || null,
    empNo: emp.emp_no || emp.empNo || emp.dynamicFields?.emp_no || null,
  };
}

// System default roles
const DEFAULT_SYSTEM_ROLES = [
  {
    roleKey: 'Administrator',
    label: 'Administrator',
    description: 'Full system access with complete administrative privileges across all modules, settings, and branches',
    isSystem: true,
    permissions: [
      'dashboard:full',
      'course-dashboard:full',
      'employee-dashboard:full',
      'stock-products:full',
      'stock-add:full',
      'stock-entries:full',
      'stock-vendors:full',
      'stock-transfers:full',
      'change-transaction-date:full',
      'reports-daily:full',
      'reports-monthly:full',
      'reports-stock:full',
      'profit-report:full',
      'student-due:full',
      'audit-log-entry:full',
      'audit-log-approval:full',
      'settings:full'
    ]
  },
  {
    roleKey: 'Editor',
    label: 'Editor',
    description: 'Standard editor role with permissions for managing academic stock, transfers, and viewing reports.',
    isSystem: true,
    permissions: [
      'dashboard:view',
      'course-dashboard:view',
      'employee-dashboard:view',
      'stock-products:full',
      'stock-add:full',
      'stock-entries:full',
      'stock-vendors:full',
      'stock-transfers:full',
      'reports-daily:view',
      'reports-monthly:view',
      'reports-stock:view',
      'student-due:view'
    ]
  },
  {
    roleKey: 'Viewer',
    label: 'Viewer',
    description: 'Read-only access across allowed dashboards, stock records, and transaction reports.',
    isSystem: true,
    permissions: [
      'dashboard:view',
      'course-dashboard:view',
      'employee-dashboard:view',
      'stock-entries:view',
      'stock-transfers:view',
      'reports-daily:view',
      'reports-monthly:view',
      'reports-stock:view'
    ]
  }
];

// Helper to seed/ensure default system roles exist in DB
const ensureSystemRoles = async () => {
  try {
    for (const def of DEFAULT_SYSTEM_ROLES) {
      const existing = await Role.findOne({ 
        $or: [
          { roleKey: def.roleKey },
          { roleKey: def.roleKey.toLowerCase() },
          { label: { $regex: `^${def.label}$`, $options: 'i' } }
        ]
      });
      if (!existing) {
        await Role.create(def);
      }
    }
  } catch (err) {
    console.error('Error ensuring system roles:', err.message);
  }
};

// GET /api/roles
const listRoles = asyncHandler(async (req, res) => {
  await ensureSystemRoles();
  const roles = await Role.find({}).sort({ isSystem: -1, createdAt: 1 });
  
  // Also count how many users currently have each role
  const subadmins = await SubAdmin.find({}).select('role');
  const roleCounts = {};
  subadmins.forEach(sa => {
    if (sa.role) {
      const rKey = sa.role.trim();
      roleCounts[rKey] = (roleCounts[rKey] || 0) + 1;
      const rLower = rKey.toLowerCase();
      if (rLower !== rKey) {
        roleCounts[rLower] = (roleCounts[rLower] || 0) + 1;
      }
    }
  });

  const formatted = roles.map(r => ({
    _id: r._id,
    roleKey: r.roleKey,
    label: r.label,
    description: r.description || '',
    permissions: r.permissions || [],
    isSystem: !!r.isSystem,
    userCount: roleCounts[r.roleKey] || roleCounts[r.label] || 0,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt
  }));

  res.json(formatted);
});

// POST /api/roles
const createRole = asyncHandler(async (req, res) => {
  const { roleKey, label, description, permissions } = req.body;
  if (!label || !String(label).trim()) {
    res.status(400);
    throw new Error('Role name is required');
  }

  const cleanLabel = String(label).trim();
  const slug = cleanLabel.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
  const cleanKey = (roleKey && String(roleKey).trim()) ? String(roleKey).trim() : slug;

  if (!cleanKey || cleanKey.length < 2) {
    res.status(400);
    throw new Error('Valid role key or name is required (minimum 2 characters)');
  }

  // Check if role key or label already exists
  const existing = await Role.findOne({
    $or: [
      { roleKey: cleanKey },
      { roleKey: { $regex: `^${cleanKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
      { label: { $regex: `^${cleanLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }
    ]
  });

  if (existing) {
    res.status(400);
    throw new Error('A role with this name or key already exists');
  }

  const created = await Role.create({
    roleKey: cleanKey,
    label: cleanLabel,
    description: description ? String(description).trim() : '',
    permissions: Array.isArray(permissions) ? permissions : [],
    isSystem: false
  });

  try {
    await UserAudit.create({
      userName: 'Administrator',
      event: 'user_management',
      action: 'Role Created',
      description: `Created new custom role: ${cleanLabel} (${cleanKey})`,
      status: 'success',
      details: { roleKey: cleanKey, label: cleanLabel, description }
    });
  } catch (err) {}

  res.status(201).json({
    _id: created._id,
    roleKey: created.roleKey,
    label: created.label,
    description: created.description,
    permissions: created.permissions,
    isSystem: false,
    userCount: 0
  });
});

// PUT /api/roles/:roleKey
const updateRole = asyncHandler(async (req, res) => {
  const { roleKey } = req.params;
  const { label, description, permissions } = req.body;

  const role = await Role.findOne({
    $or: [
      { roleKey },
      { _id: roleKey.match(/^[0-9a-fA-F]{24}$/) ? roleKey : null }
    ]
  });

  if (!role) {
    res.status(404);
    throw new Error('Role not found');
  }

  if (label && String(label).trim()) {
    role.label = String(label).trim();
  }

  if (description !== undefined) {
    role.description = String(description).trim();
  }

  // If role is Administrator, permissions cannot be restricted
  if (role.roleKey === 'Administrator' || role.roleKey === 'super_admin') {
    // Administrator retains full access
  } else if (permissions !== undefined) {
    role.permissions = Array.isArray(permissions) ? permissions : [];
  }

  const saved = await role.save();

  try {
    await UserAudit.create({
      userName: 'Administrator',
      event: 'user_management',
      action: 'Role Configured',
      description: `Updated role configuration for ${saved.label} (${saved.roleKey})`,
      status: 'success',
      details: { roleKey: saved.roleKey, label: saved.label, permissionsCount: saved.permissions?.length }
    });
  } catch (err) {}

  res.json({
    _id: saved._id,
    roleKey: saved.roleKey,
    label: saved.label,
    description: saved.description,
    permissions: saved.permissions,
    isSystem: saved.isSystem
  });
});

// DELETE /api/roles/:roleKey
const deleteRole = asyncHandler(async (req, res) => {
  const { roleKey } = req.params;

  const role = await Role.findOne({
    $or: [
      { roleKey },
      { _id: roleKey.match(/^[0-9a-fA-F]{24}$/) ? roleKey : null }
    ]
  });

  if (!role) {
    res.status(404);
    throw new Error('Role not found');
  }

  if (role.isSystem || ['Administrator', 'Editor', 'Viewer'].includes(role.roleKey)) {
    res.status(400);
    throw new Error('System roles cannot be deleted');
  }

  // Check if any subAdmin is currently using this role
  const assignedUsersCount = await SubAdmin.countDocuments({
    $or: [
      { role: role.roleKey },
      { role: role.label }
    ]
  });

  if (assignedUsersCount > 0) {
    res.status(400);
    throw new Error(`Cannot delete role "${role.label}" because ${assignedUsersCount} user(s) are currently assigned to it. Please reassign those users first.`);
  }

  await Role.findByIdAndDelete(role._id);

  try {
    await UserAudit.create({
      userName: 'Administrator',
      event: 'user_management',
      action: 'Role Deleted',
      description: `Deleted custom role: ${role.label} (${role.roleKey})`,
      status: 'warning',
      details: { roleKey: role.roleKey, label: role.label }
    });
  } catch (err) {}

  res.json({ message: `Role "${role.label}" deleted successfully` });
});

// GET /api/subadmins
const listSubAdmins = asyncHandler(async (req, res) => {
  const subadmins = await SubAdmin.find({})
    .populate('assignedCollege', 'name location')
    .populate('assignedBranch', 'name location')
    .populate('assignedColleges', 'name location')
    .select('-password');
    
  let conn = getEmployeeConnection();
  if (!conn) {
    try {
      conn = await connectEmployeeDB();
    } catch (e) {}
  }

  const results = await Promise.all(subadmins.map(async (sa) => {
    const { primaryCollege, collegesList } = resolveUserColleges(sa);
    let employeeName = null;
    let empNo = sa.empNo || null;

    if (sa.role === 'Administrator' || sa.name === 'superadmin') {
      return { 
        _id: sa._id, 
        name: 'Administrator', 
        empNo: null,
        employeeName: 'Administrator',
        role: 'Administrator', 
        permissions: sa.permissions || [], 
        assignedCollege: primaryCollege,
        assignedBranch: primaryCollege,
        assignedColleges: collegesList
      };
    }

    if (conn) {
      try {
        const emp = await findHrmsEmployeeByKey(conn, sa.empNo || sa.name);
        if (emp) {
          employeeName = emp.employeeName;
          if (!empNo && emp.empNo) empNo = emp.empNo;
        }
      } catch (err) {}
    }

    return { 
      _id: sa._id, 
      name: sa.name, 
      empNo: empNo || sa.empNo || null,
      employeeName,
      role: sa.role, 
      permissions: sa.permissions || [], 
      assignedCollege: primaryCollege,
      assignedBranch: primaryCollege,
      assignedColleges: collegesList
    };
  }));

  res.json(results);
});

// POST /api/subadmins
const createSubAdmin = asyncHandler(async (req, res) => {
  const { name, empNo, password, role, permissions, assignedCollege, assignedBranch, assignedColleges } = req.body;
  
  const targetColleges = normalizeAssignedCollegeIds(assignedColleges, assignedCollege, assignedBranch);
  const primaryTargetCollege = targetColleges[0] || null;

  if (!name && !empNo) {
    res.status(400);
    throw new Error('Name or Employee ID is required');
  }

  const effectiveName = (name || empNo).trim();
  let effectiveEmpNo = empNo ? String(empNo).trim() : null;

  let conn = getEmployeeConnection();
  if (!conn) {
    try {
      conn = await connectEmployeeDB();
    } catch (e) {}
  }

  let finalPassword = password;
  if (conn) {
    try {
      const searchKey = effectiveEmpNo || effectiveName;
      const escaped = searchKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const emp = await conn.collection('employees').findOne({
        $or: [
          { emp_no: searchKey },
          { emp_no: { $regex: `^${escaped}$`, $options: 'i' } },
          { email: searchKey.toLowerCase() },
          { phone_number: searchKey },
          { employee_name: { $regex: `^${escaped}$`, $options: 'i' } }
        ]
      });
      if (emp) {
        if (!effectiveEmpNo && emp.emp_no) {
          effectiveEmpNo = String(emp.emp_no).trim();
        }
        if (!finalPassword) {
          finalPassword = emp.plain_password || emp.password;
        }
      }
    } catch (err) {}
  }

  if (!finalPassword) {
    res.status(400);
    throw new Error('Password is required');
  }

  const queryOr = [{ name: effectiveName }];
  if (effectiveEmpNo) {
    queryOr.push({ empNo: effectiveEmpNo });
    queryOr.push({ name: effectiveEmpNo });
  }
  const exists = await SubAdmin.findOne({ $or: queryOr });
  if (exists) {
    res.status(400);
    throw new Error('User with this name/ID or Employee Number already exists');
  }

  const created = await SubAdmin.create({ 
    name: effectiveName, 
    empNo: effectiveEmpNo || null,
    password: finalPassword, 
    role: role || 'Editor', 
    permissions: permissions || [], 
    assignedCollege: primaryTargetCollege,
    assignedColleges: targetColleges
  });
  await created.populate([
    { path: 'assignedCollege', select: 'name location' },
    { path: 'assignedColleges', select: 'name location' },
  ]);

  let employeeName = null;
  let resolvedEmpNo = created.empNo || null;
  let empConn = getEmployeeConnection();
  if (!empConn) {
    try {
      empConn = await connectEmployeeDB();
    } catch (e) {}
  }
  if (empConn) {
    try {
      const emp = await findHrmsEmployeeByKey(empConn, created.empNo || created.name);
      if (emp) {
        employeeName = emp.employeeName;
        if (!resolvedEmpNo && emp.empNo) resolvedEmpNo = emp.empNo;
      }
    } catch (err) {}
  }

  const { primaryCollege, collegesList } = resolveUserColleges(created);
  const collegeNames = collegesList.map(c => c?.name).filter(Boolean).join(', ');

  try {
    await UserAudit.create({
      userId: created._id,
      userName: created.name,
      empNo: resolvedEmpNo || '',
      userRole: created.role || 'Editor',
      college: primaryCollege?._id || primaryCollege || null,
      collegeName: collegeNames || primaryCollege?.name || '',
      event: 'user_management',
      action: 'User Account Created',
      description: `Created user ${created.name} (${created.role || 'Editor'}) with college ${collegeNames || 'Global'}`,
      status: 'success',
      details: { name: created.name, role: created.role, empNo: resolvedEmpNo, assignedColleges: targetColleges }
    });
  } catch (err) {}
  
  res.status(201).json({ 
    _id: created._id, 
    name: created.name, 
    empNo: resolvedEmpNo,
    employeeName,
    role: created.role, 
    permissions: created.permissions, 
    assignedCollege: primaryCollege,
    assignedBranch: primaryCollege,
    assignedColleges: collegesList
  });
});

// PUT /api/subadmins/:id
const updateSubAdmin = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, empNo, password, role, permissions, assignedCollege, assignedBranch, assignedColleges } = req.body;
  const sub = await SubAdmin.findById(id).select('+password');
  if (!sub) {
    res.status(404);
    throw new Error('User not found');
  }
  if (name) sub.name = name;
  if (empNo !== undefined) sub.empNo = empNo ? String(empNo).trim() : null;
  if (role) sub.role = role;
  if (password) sub.password = password;
  if (permissions !== undefined) sub.permissions = permissions;
  
  if (assignedColleges !== undefined) {
    const normalizedIds = normalizeAssignedCollegeIds(assignedColleges);
    sub.assignedColleges = normalizedIds;
    sub.assignedCollege = normalizedIds[0] || null;
    sub.assignedBranch = normalizedIds[0] || null;
  } else if (assignedCollege !== undefined) {
    const normalizedIds = normalizeAssignedCollegeIds(undefined, assignedCollege, undefined);
    sub.assignedCollege = normalizedIds[0] || null;
    sub.assignedColleges = normalizedIds;
  } else if (assignedBranch !== undefined) {
    const normalizedIds = normalizeAssignedCollegeIds(undefined, undefined, assignedBranch);
    sub.assignedCollege = normalizedIds[0] || null;
    sub.assignedColleges = normalizedIds;
  }

  const saved = await sub.save();
  await saved.populate([
    { path: 'assignedCollege', select: 'name location' },
    { path: 'assignedColleges', select: 'name location' },
  ]);

  let employeeName = null;
  let resolvedEmpNo = saved.empNo || null;
  let empConn = getEmployeeConnection();
  if (!empConn) {
    try {
      empConn = await connectEmployeeDB();
    } catch (e) {}
  }
  if (empConn) {
    try {
      const emp = await findHrmsEmployeeByKey(empConn, saved.empNo || saved.name);
      if (emp) {
        employeeName = emp.employeeName;
        if (!resolvedEmpNo && emp.empNo) resolvedEmpNo = emp.empNo;
      }
    } catch (err) {}
  }

  const { primaryCollege, collegesList } = resolveUserColleges(saved);
  const collegeNames = collegesList.map(c => c?.name).filter(Boolean).join(', ');

  try {
    await UserAudit.create({
      userId: saved._id,
      userName: saved.name,
      empNo: resolvedEmpNo || '',
      userRole: saved.role || 'Editor',
      college: primaryCollege?._id || primaryCollege || null,
      collegeName: collegeNames || primaryCollege?.name || '',
      event: 'user_management',
      action: 'User Access / Role Updated',
      description: `Updated access features for user ${saved.name} (Role: ${saved.role})`,
      status: 'success',
      details: { name: saved.name, role: saved.role, empNo: resolvedEmpNo, assignedColleges: collegesList.map(c => c?._id || c) }
    });
  } catch (err) {}

  res.json({ 
    _id: saved._id, 
    name: saved.name, 
    empNo: resolvedEmpNo,
    employeeName,
    role: saved.role, 
    permissions: saved.permissions, 
    assignedCollege: primaryCollege,
    assignedBranch: primaryCollege,
    assignedColleges: collegesList
  });
});

// DELETE /api/subadmins/:id
const deleteSubAdmin = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const sub = await SubAdmin.findById(id);
  if (!sub) {
    res.status(404);
    throw new Error('User not found');
  }
  await SubAdmin.findByIdAndDelete(id);

  try {
    await UserAudit.create({
      userName: sub.name,
      empNo: sub.empNo || '',
      userRole: sub.role || 'Editor',
      event: 'user_management',
      action: 'User Deleted',
      description: `Deleted portal user ${sub.name} (${sub.role})`,
      status: 'warning',
      details: { name: sub.name, role: sub.role }
    });
  } catch (err) {}

  res.json({ message: 'Deleted' });
});

// POST /api/subadmins/login
const loginSubAdmin = asyncHandler(async (req, res) => {
  const { name, password } = req.body;
  if (!name || !password) {
    res.status(400);
    throw new Error('User ID and password are required');
  }

  const trimmedName = String(name).trim();
  const escapedName = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // 1. Check local SubAdmin record first (by empNo OR username/name)
  const sub = await SubAdmin.findOne({ 
    $or: [
      { empNo: trimmedName },
      { empNo: { $regex: `^${escapedName}$`, $options: 'i' } },
      { name: { $regex: `^${escapedName}$`, $options: 'i' } }
    ]
  })
    .select('+password')
    .populate('assignedCollege', 'name')
    .populate('assignedBranch', 'name')
    .populate('assignedColleges', 'name');

  if (sub) {
    const ok = await sub.comparePassword(password);
    if (ok) {
      let employeeName = null;
      let empNo = sub.empNo || null;
      let conn = getEmployeeConnection();
      if (!conn) {
        try { conn = await connectEmployeeDB(); } catch (e) {}
      }

      if (sub.role === 'Administrator' || sub.name === 'superadmin') {
        employeeName = 'Administrator';
        empNo = null;
      } else if (conn) {
        try {
          const emp = await findHrmsEmployeeByKey(conn, sub.empNo || sub.name);
          if (emp) {
            employeeName = emp.employeeName;
            if (!empNo && emp.empNo) empNo = emp.empNo;
          }
        } catch (err) {}
      }

      const { primaryCollege, collegesList } = resolveUserColleges(sub);

      // Record successful login audit in UserAudit
      try {
        await UserAudit.create({
          userId: sub._id,
          userName: employeeName || sub.name,
          empNo: empNo || sub.empNo || '',
          userRole: sub.role || 'Editor',
          college: primaryCollege?._id || primaryCollege || null,
          collegeName: collegesList.map(c => c?.name).filter(Boolean).join(', ') || primaryCollege?.name || '',
          event: 'login',
          action: 'User Logged In',
          description: `${employeeName || sub.name} (${sub.role || 'Editor'}) logged in to Stationary Management`,
          loginTime: new Date(),
          ip: req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
          status: 'success',
          details: {
            method: 'Local Credentials',
            empNo: empNo || sub.empNo,
          }
        });
      } catch (auditErr) {}

      return res.json({ 
        _id: sub._id, 
        name: sub.name, 
        empNo: empNo || sub.empNo || null,
        emp_no: empNo || sub.empNo || null,
        employeeName,
        employee_name: employeeName,
        role: sub.role, 
        permissions: sub.permissions || [], 
        assignedCollege: primaryCollege,
        assignedBranch: primaryCollege,
        assignedColleges: collegesList
      });
    }
  }

  // 2. Check HRMS database dynamically
  let conn = getEmployeeConnection();
  if (!conn) {
    try {
      conn = await connectEmployeeDB();
    } catch (e) {
      console.error('[Login] Connecting to HRMS failed:', e.message);
    }
  }

  if (conn) {
    try {
      const hrmsConditions = [
        { emp_no: trimmedName },
        { email: trimmedName.toLowerCase() },
        { phone_number: trimmedName },
        { employee_name: { $regex: `^${escapedName}$`, $options: 'i' } }
      ];
      if (sub && sub.empNo) {
        hrmsConditions.push({ emp_no: sub.empNo });
      }

      const emp = await conn.collection('employees').findOne({
        $or: hrmsConditions
      });

      if (emp) {
        let isMatch = false;
        const candidatePassword = String(password).trim();

        if (emp.plain_password && String(emp.plain_password).trim() === candidatePassword) {
          isMatch = true;
        }

        if (!isMatch && emp.password) {
          try {
            isMatch = await bcrypt.compare(candidatePassword, emp.password);
          } catch (err) {
            console.error('[Login] HRMS password compare error:', err.message);
          }
        }

        if (isMatch) {
          const searchConditions = [];
          if (emp.emp_no) {
            searchConditions.push({ empNo: String(emp.emp_no).trim() });
            searchConditions.push({ name: String(emp.emp_no).trim() });
          }
          if (emp.employee_name) {
            searchConditions.push({ 
              name: { $regex: `^${emp.employee_name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } 
            });
          }
          searchConditions.push({ empNo: trimmedName });
          searchConditions.push({ name: { $regex: `^${escapedName}$`, $options: 'i' } });

          const existingSub = await SubAdmin.findOne({ $or: searchConditions })
            .select('+password')
            .populate('assignedCollege', 'name')
            .populate('assignedBranch', 'name')
            .populate('assignedColleges', 'name');

          if (existingSub) {
            try {
              let shouldSave = false;
              if (!existingSub.empNo && emp.emp_no) {
                existingSub.empNo = String(emp.emp_no).trim();
                shouldSave = true;
              }
              const isLocalMatch = await existingSub.comparePassword(candidatePassword).catch(() => false);
              if (!isLocalMatch) {
                existingSub.password = candidatePassword;
                shouldSave = true;
              }
              if (!existingSub.role || existingSub.role === 'faculty' || existingSub.role.toLowerCase() === 'faculty') {
                existingSub.role = 'Editor';
                shouldSave = true;
              }
              if (shouldSave) {
                await existingSub.save();
              }
            } catch (syncErr) {}
          }

          // Record HRMS successful login audit
          try {
            await UserAudit.create({
              userId: existingSub ? existingSub._id : null,
              userName: emp.employee_name || emp.emp_no || trimmedName,
              empNo: emp.emp_no || trimmedName,
              userRole: existingSub ? existingSub.role : 'Editor',
              college: existingSub?.assignedCollege?._id || existingSub?.assignedCollege || null,
              collegeName: existingSub?.assignedCollege?.name || '',
              event: 'login',
              action: 'User Logged In',
              description: `${emp.employee_name || emp.emp_no} logged in via HRMS credentials`,
              loginTime: new Date(),
              ip: req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '',
              userAgent: req.headers['user-agent'] || '',
              status: 'success',
              details: {
                method: 'HRMS Authentication',
                department: emp.department || '',
              }
            });
          } catch (auditErr) {}

          const { primaryCollege: existingPrimaryCollege, collegesList: existingCollegesList } = resolveUserColleges(existingSub);
          return res.json({
            _id: existingSub ? existingSub._id : emp._id,
            name: existingSub ? existingSub.name : (emp.employee_name || emp.emp_no || trimmedName),
            empNo: (existingSub && existingSub.empNo) || emp.emp_no || null,
            emp_no: (existingSub && existingSub.empNo) || emp.emp_no || null,
            employeeName: emp.employee_name || null,
            employee_name: emp.employee_name || null,
            role: existingSub ? existingSub.role : 'Editor',
            permissions: existingSub ? (existingSub.permissions || []) : [],
            assignedCollege: existingPrimaryCollege,
            assignedBranch: existingPrimaryCollege,
            assignedColleges: existingCollegesList,
            email: emp.email
          });
        }
      }
    } catch (hrmsError) {
      console.error('[Login] Error during HRMS verification:', hrmsError);
    }
  }

  res.status(401);
  throw new Error('Invalid credentials');
});

module.exports = {
  listSubAdmins,
  createSubAdmin,
  updateSubAdmin,
  deleteSubAdmin,
  loginSubAdmin,
  listRoles,
  createRole,
  updateRole,
  deleteRole,
};
