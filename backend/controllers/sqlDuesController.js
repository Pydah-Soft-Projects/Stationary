const asyncHandler = require('express-async-handler');
const { getMySqlPool } = require('../config/mysql'); // Use your MySQL config path
const { Product } = require('../models/productModel'); // MongoDB Product
const { Transaction } = require('../models/transactionModel'); // MongoDB Transaction
const { normalizeStudentRow } = require('./sqlStudentController');
const { productAppliesToStudent } = require('../utils/productApplicability');
const { normalizeAcademicYearLabel } = require('../utils/academicYears');

const DEFAULT_STUDENT_TABLE = 'students';

const parseAcademicUnitNumber = (val) => {
    if (val === null || val === undefined) return null;
    const raw = String(val).trim().toUpperCase();
    if (!raw || raw === 'ALL') return null;
    if (raw === 'I') return 1;
    if (raw === 'II') return 2;
    if (raw === 'III') return 3;
    if (raw === 'IV') return 4;
    if (raw === 'V') return 5;
    if (raw === 'VI') return 6;
    if (raw === 'VII') return 7;
    if (raw === 'VIII') return 8;
    const match = raw.match(/\d+/);
    if (!match) return null;
    const parsed = parseInt(match[0], 10);
    return Number.isNaN(parsed) ? null : parsed;
};

/**
 * Get Student Dues Report
 * Fetches students from MySQL based on filters, then calculates dues based on MongoDB Products and Transactions.
 * optimized to perform heavy lifting on backend.
 */
const getStudentDues = asyncHandler(async (req, res) => {
    const startTime = Date.now();
    const pool = getMySqlPool();
    if (!pool) {
        res.status(500);
        throw new Error('MySQL pool is not configured.');
    }

    const {
        course,
        branch,
        year,
        semester,
        academicYear,
        search,
        kitId, // single kit filter (legacy)
        kitIds, // multiple kit filter
        studentStatus, // single status
        studentStatuses, // multiple statuses (comma-separated or array)
        limit = 50,
        page = 1,
        includeSummary = 'false', // to return total counts
    } = req.query;

    console.log('getStudentDues params:', { course, branch, year, page, kitId, kitIds, studentStatus, studentStatuses });

    // Handle kitIds (could be string or array)
    let selectedKitIds = [];
    if (kitIds) {
        selectedKitIds = Array.isArray(kitIds) ? kitIds : String(kitIds).split(',');
    } else if (kitId) {
        selectedKitIds = [kitId];
    }

    // Handle student statuses
    let selectedStatuses = [];
    if (studentStatuses) {
        selectedStatuses = Array.isArray(studentStatuses) ? studentStatuses : String(studentStatuses).split(',');
    } else if (studentStatus) {
        selectedStatuses = Array.isArray(studentStatus) ? studentStatus : String(studentStatus).split(',');
    }
    selectedStatuses = selectedStatuses.map(s => String(s).trim()).filter(Boolean);


    const targetCourseId = req.query.courseId || (course && /^\d+$/.test(String(course).trim()) ? String(course).trim() : null);
    let targetCourseName = course && !/^\d+$/.test(String(course).trim()) && course !== 'all' ? String(course).trim() : null;

    if (targetCourseId && !targetCourseName) {
        try {
            const [cRows] = await pool.query('SELECT name FROM courses WHERE id = ?', [targetCourseId]);
            if (cRows && cRows.length > 0) {
                targetCourseName = cRows[0].name;
            }
        } catch (cErr) {
            console.warn('[Dues] Failed to lookup course name for id:', targetCourseId);
        }
    }

    // OPTIMIZATION: Require Course Selection
    // Fetching ALL students from SQL is too heavy. We enforce selecting a course first.
    if (!course && !targetCourseId) {
        return res.json({
            students: [],
            total: 0,
            stats: {
                totalStudents: 0,
                totalPendingItems: 0,
                totalPendingAmount: 0,
                impactedCourses: 0
            },
            page: 1,
            totalPages: 0,
            message: 'Please select a course to view dues.'
        });
    }

    // 1. Build MySQL Query to fetch students matching filters
    const tableName = process.env.DB_STUDENTS_TABLE || DEFAULT_STUDENT_TABLE;
    const conditions = [];
    const params = [];

    if (targetCourseId) {
        conditions.push(`(course_id = ? OR course = ?)`);
        params.push(parseInt(targetCourseId, 10), targetCourseId);
    } else if (targetCourseName) {
        conditions.push(`course = ?`);
        params.push(targetCourseName);
    }
    const targetBranchId = req.query.branchId || (branch && /^\d+$/.test(String(branch).trim()) ? String(branch).trim() : null);
    const targetBranchName = branch && !/^\d+$/.test(String(branch).trim()) && branch !== 'all' ? String(branch).trim() : null;

    if (targetBranchId) {
        conditions.push(`(branch_id = ? OR branch = ?)`);
        params.push(parseInt(targetBranchId, 10), targetBranchId);
    } else if (targetBranchName) {
        const bLower = targetBranchName.toLowerCase().trim();
        let branchOptions = [bLower];
        
        if (bLower === 'cse' || bLower.includes('computer science')) {
            branchOptions = ['cse', 'computer science', 'computer science engineering', 'computer science and engineering'];
        } else if (bLower === 'ece' || bLower.includes('electronics')) {
            branchOptions = ['ece', 'electronics', 'electronics & communication engineering', 'electronics and communication engineering', 'electronics and communications engineering'];
        } else if (bLower === 'eee' || bLower.includes('electrical')) {
            branchOptions = ['eee', 'electrical', 'electrical and electronics engineering', 'electrical & electronics engineering', 'electrical & electronics', 'electrical and electronics'];
        } else if (bLower === 'mech' || bLower.includes('mechanical')) {
            branchOptions = ['mech', 'mechanical', 'mechanical engineering'];
        } else if (bLower === 'civil') {
            branchOptions = ['civil', 'civil engineering'];
        } else if (bLower === 'it' || bLower.includes('information technology')) {
            branchOptions = ['it', 'information technology'];
        }

        const placeholders = branchOptions.map(() => '?').join(',');
        conditions.push(`(branch IN (${placeholders}) OR branch LIKE ? OR ? LIKE CONCAT('%', branch, '%'))`);
        params.push(...branchOptions, `%${bLower}%`, bLower);
    }
    const targetYearNum = parseAcademicUnitNumber(year);
    const targetSemesterNum = parseAcademicUnitNumber(semester);

    if (year && year !== 'all') {
        const yStr = targetYearNum !== null ? String(targetYearNum) : String(year).trim();
        let yearOptions = [yStr];
        
        if (yStr === '1') yearOptions.push('I');
        else if (yStr === '2') yearOptions.push('II');
        else if (yStr === '3') yearOptions.push('III');
        else if (yStr === '4') yearOptions.push('IV');
        
        const placeholders = yearOptions.map(() => '?').join(',');
        conditions.push(`current_year IN (${placeholders})`);
        params.push(...yearOptions);
    }
    if (semester && semester !== 'all') {
        const sStr = targetSemesterNum !== null ? String(targetSemesterNum) : String(semester).trim();
        let semOptions = [sStr];
        
        if (sStr === '1') semOptions.push('I');
        else if (sStr === '2') semOptions.push('II');
        else if (sStr === '3') semOptions.push('III');
        else if (sStr === '4') semOptions.push('IV');
        
        const placeholders = semOptions.map(() => '?').join(',');
        conditions.push(`current_semester IN (${placeholders})`);
        params.push(...semOptions);
    }
    if (search) {
        const searchPattern = `%${search}%`;
        conditions.push(`(student_name LIKE ? OR admission_number LIKE ? OR student_mobile LIKE ?)`);
        params.push(searchPattern, searchPattern, searchPattern);
    }

    // Filter out cancelled/withdrawn students in memory since 'status' column might not exist in SQL
    // conditions.push(`(status IS NULL OR LOWER(status) NOT LIKE '%cancel%' AND LOWER(status) NOT LIKE '%withdrawn%')`);

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // NOTE: To ensure correct pagination of "Students with Dues" (since "Paid" students are filtered out),
    // and to provide correct "Total Pending Amount" stats, we must fetch ALL matching candidates from SQL,
    // process their dues, and THEN paginate the resulting list.

    // 1. Fetch ALL matching students (No Limit/Offset in SQL)
    const sql = `SELECT * FROM \`${tableName}\` ${whereClause} ORDER BY admission_number DESC`;
    const sqlParams = [...params];

    // 2. Prepare Product Query (Mongo)
    const productOr = [];
    const courseForProduct = targetCourseName || course;
    const normalizedCourseForProduct = String(courseForProduct || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    if (normalizedCourseForProduct) {
        const escapedChars = normalizedCourseForProduct
            .split('')
            .map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const courseRegex = new RegExp(`^[^a-z0-9]*${escapedChars.join('[^a-z0-9]*')}[^a-z0-9]*$`, 'i');
        productOr.push({ forCourse: courseRegex });
    } else if (courseForProduct) {
        productOr.push({
            forCourse: { $in: [courseForProduct, courseForProduct.toLowerCase().trim(), courseForProduct.toUpperCase().trim()] }
        });
    }

    if (targetCourseId && !Number.isNaN(Number(targetCourseId))) {
        productOr.push({ forCourseId: Number(targetCourseId) });
    }

    const validSelectedKitIds = selectedKitIds
        .map(id => String(id).trim())
        .filter(id => /^[0-9a-fA-F]{24}$/.test(id));
    if (validSelectedKitIds.length > 0) {
        productOr.push({ _id: { $in: validSelectedKitIds } });
    }

    const productQuery = productOr.length > 0 ? { $or: productOr } : {};

    try {
        // Execute SQL and Product Fetch in Parallel
        const fetchStart = Date.now();
        const [sqlResult, fetchedProducts] = await Promise.all([
            pool.query(sql, sqlParams),
            Product.find(productQuery)
                .select('_id name price isSet setItems forCourse forCourseId branch branchIds years year semesters academicYears applicabilityMode applicableStudents')
                .lean()
        ]);
        const targetAcademicYear = academicYear && academicYear !== 'all' ? normalizeAcademicYearLabel(academicYear) : '';
        const allProducts = targetAcademicYear
            ? fetchedProducts.filter(p =>
                Array.isArray(p.academicYears) &&
                p.academicYears.some(ay => normalizeAcademicYearLabel(ay) === targetAcademicYear)
            )
            : fetchedProducts;
        console.log(`[Dues] FetchData took ${Date.now() - fetchStart}ms`);

        const [rows] = sqlResult;

        console.log(`[Dues] Debug: SQL Query returned ${rows?.length || 0} rows.`);

        let allStudents = Array.isArray(rows) ? rows.map(row => {
            const student = normalizeStudentRow(row);
            delete student._sourceRow;
            return student;
        }) : [];

        // Enforce strict selected year / semester after row normalization so students from other years are excluded
        if (targetYearNum !== null) {
            allStudents = allStudents.filter(student => parseAcademicUnitNumber(student.year) === targetYearNum);
        }
        if (targetSemesterNum !== null) {
            allStudents = allStudents.filter(student => parseAcademicUnitNumber(student.semester) === targetSemesterNum);
        }

        // Student status filter logic
        const hasStatusParam = Boolean(req.query.studentStatus || req.query.studentStatuses);
        const isAllSelected = selectedStatuses.some(s => s.toLowerCase() === 'all');

        if (hasStatusParam && !isAllSelected && selectedStatuses.length > 0) {
            const statusSet = new Set(selectedStatuses.map(s => s.toLowerCase()));
            allStudents = allStudents.filter(student => {
                const s = String(student.status || '').trim().toLowerCase();
                if (statusSet.has(s)) return true;
                if (statusSet.has('course completed') && (s === 'course complated' || s === 'course completed')) return true;
                if ((statusSet.has('rejoined') || statusSet.has('re-joined')) && (s === 'rejoined' || s === 're-joined')) return true;
                if (statusSet.has('admission cancelled') && s.includes('cancel')) return true;
                return false;
            });
        } else if (!hasStatusParam) {
            // Default filter if no student status param is specified:
            // Filter out withdrawn/cancelled students for backward compatibility
            allStudents = allStudents.filter(student => {
                const status = String(student.status || '').toLowerCase();
                return !status.includes('cancel') && !status.includes('withdrawn') && !status.includes('discontinued');
            });
        }


        console.log(`[Dues] Debug: After filtering active students: ${allStudents.length}`);

        if (allStudents.length === 0) {
            return res.json({
                students: [],
                total: 0,
                stats: {
                    totalStudents: 0,
                    totalPendingItems: 0,
                    totalPendingAmount: 0,
                    impactedCourses: 0
                },
                page: parseInt(page),
                totalPages: 0
            });
        }

        // 3. Fetch Transactions (Paid + Credit)
        const sqlIds = allStudents.map(s => String(s.id));
        const admNos = allStudents.map(s => String(s.studentId));
        const distinctIds = [...new Set([...sqlIds, ...admNos])];

        const txnStart = Date.now();
        const transactions = await Transaction.find({
            $or: [
                { 'student.sqlId': { $in: distinctIds } },
                { 'student.studentId': { $in: distinctIds } }
            ]
        })
            .select('isPaid student.sqlId student.studentId student.year student.semester items.name items.productId items.isSet items.status items.setComponents') 
            .lean();
        console.log(`[Dues] FetchTransactions took ${Date.now() - txnStart}ms`);

        // Pre-calculate Kit Component Map for Implicit Kit Satisfaction
        const kitMap = new Map();
        allProducts.forEach(p => {
            if (p.isSet && p.setItems) {
                kitMap.set(String(p._id), p.setItems.map(item => String(item.product)));
            }
        });

        // Build Transaction Map:
        // - studentItemsMap: StudentID -> Set<ItemKey>
        // - studentIndividualItems: StudentID -> Array<{ key, year }> for non-kit items only (used by Implicit Kit Satisfaction)
        const studentItemsMap = {};
        const studentIndividualItems = {};
        const addItem = (sid, itemName) => {
            if (!studentItemsMap[sid]) studentItemsMap[sid] = new Set();
            const key = String(itemName || '').toLowerCase().trim().replace(/\s+/g, '_');
            if (key) studentItemsMap[sid].add(key);
        };
        const addIndividualItem = (sid, key, txnYear) => {
            if (!key) return;
            if (!studentIndividualItems[sid]) studentIndividualItems[sid] = [];
            studentIndividualItems[sid].push({ key, year: txnYear });
        };

        transactions.forEach(txn => {
            const sqlId = txn.student?.sqlId ? String(txn.student.sqlId).trim() : null;
            const admNo = txn.student?.studentId ? String(txn.student.studentId).trim() : null;
            const studentKeys = [sqlId, admNo].filter(Boolean);
            const txnYear = parseAcademicUnitNumber(txn.student?.year);

            if (studentKeys.length === 0) return;

            if (txn.items) {
                txn.items.forEach(item => {
                    // Exclude paid kits where some components were not taken (partial status):
                    // Students who already paid for a kit (with untaken components tracked in Zero-Stock Dues)
                    // should not appear in the payment due list for that kit.
                    const isPaidPartialKit = Boolean(txn.isPaid && item.isSet && item.status === 'partial');
                    if (item.status === 'partial' && !isPaidPartialKit) return;

                    studentKeys.forEach(sid => {
                        addItem(sid, item.name);
                        if (item.productId) {
                            addItem(sid, `id:${item.productId}`);
                            if (!item.isSet) {
                                addIndividualItem(sid, `id:${item.productId}`, txnYear);
                            }
                        }

                        // If it's a kit, also mark taken components as received (for standalone item checks only, not other kits)
                        if (item.isSet && item.setComponents) {
                            item.setComponents.forEach(comp => {
                                if (comp.taken && comp.productId) addItem(sid, `id:${comp.productId}`);
                                if (comp.taken && comp.name) addItem(sid, comp.name);
                            });
                        }
                    });
                });
            }
        });

        const calcStart = Date.now();
        // 4. Calculate Dues for each student
        const dueReports = allStudents.map(student => {
            const sid1 = String(student.id);
            const sid2 = String(student.studentId);
            const studentReceivedItems = new Set([
                ...(studentItemsMap[sid1] || []),
                ...(studentItemsMap[sid2] || [])
            ]);
            const studentIndividualList = [
                ...(studentIndividualItems[sid1] || []),
                ...(studentIndividualItems[sid2] || [])
            ];

            // Filter Applicable Products for *this* student (ignore kit academicYears batch check unless filtered explicitly above)
            const applicableProducts = allProducts.filter((product) =>
                productAppliesToStudent({ ...product, academicYears: [] }, student)
            );

            // Identify Missing items
            const pendingItems = [];
            let pendingCost = 0;

            applicableProducts.forEach(prod => {
                const prodKey = prod.name ? prod.name.toLowerCase().trim().replace(/\s+/g, '_') : '';
                const receivedByName = prodKey ? studentReceivedItems.has(prodKey) : false;
                const receivedById = prod._id && studentReceivedItems.has(`id:${prod._id}`);
                
                let isReceived = receivedByName || receivedById;

                // Implicit Kit Satisfaction Check:
                // Only treat a kit as satisfied if all its components were received as individual (non-kit) items
                // in the student's current study year (never from another kit or an earlier study year).
                if (!isReceived && prod.isSet) {
                    const componentIds = kitMap.get(String(prod._id)) || [];
                    if (componentIds.length > 0) {
                        const studentYearNum = parseAcademicUnitNumber(student.year);
                        const matchingCompKeys = new Set(
                            studentIndividualList
                                .filter(entry =>
                                    entry.year === null ||
                                    studentYearNum === null ||
                                    entry.year === studentYearNum
                                )
                                .map(entry => entry.key)
                        );
                        const allComponentsReceived = componentIds.every(compId =>
                            matchingCompKeys.has(`id:${compId}`)
                        );
                        if (allComponentsReceived) {
                            isReceived = true;
                        }
                    }
                }

                if (!isReceived) {
                    // If specific KITS are filtered, only add to pending if it's one of them
                    if (selectedKitIds.length > 0 && !selectedKitIds.includes(String(prod._id))) {
                        return;
                    }

                    pendingItems.push({
                        _id: prod._id,
                        name: prod.name,
                        price: prod.price,
                        type: prod.isSet ? 'Kit' : 'Item',
                        _key: prodKey
                    });
                    pendingCost += (Number(prod.price) || 0);
                }
            });

            if (pendingItems.length === 0 && !req.query.showAll) return null; // Skip if no dues (unless showing all)

            const issuedCount = applicableProducts.length - pendingItems.length;
            const completion = applicableProducts.length > 0 ? (issuedCount / applicableProducts.length) * 100 : 100;

            return {
                student: {
                    _id: student.id,
                    id: student.id,
                    studentId: student.studentId,
                    name: student.name,
                    course: student.course,
                    branch: student.branch,
                    year: student.year,
                    semester: student.semester,
                    pin: student.pin,
                    phoneNumber: student.phoneNumber,
                    status: student.status,
                },
                pendingItems,
                totalDue: pendingCost,
                itemsCount: pendingItems.length,
                // Frontend expects these for progress bar:
                mappedProducts: applicableProducts,
                issuedCount: issuedCount,
                pendingCount: pendingItems.length,
                completion: completion
            };

        }).filter(Boolean); // Remove nulls
        console.log(`[Dues] CalculateDues took ${Date.now() - calcStart}ms`);
        console.log(`[Dues] TotalDuration: ${Date.now() - startTime}ms`);

        // 5. Calculate Stats (Global and Branch-wise)
        const unpaidReports = dueReports.filter(r => r.itemsCount > 0);
        const totalStudentsWithDues = unpaidReports.length;
        const totalEnrolled = allStudents.length;
        const paidStudents = totalEnrolled - totalStudentsWithDues;

        const totalPendingAmount = unpaidReports.reduce((sum, r) => sum + r.totalDue, 0);
        const totalPendingItems = unpaidReports.reduce((sum, r) => sum + r.itemsCount, 0);
        const impactedCourses = new Set(unpaidReports.map(r => r.student?.course)).size;

        // NEW: Calculate Branch-wise Stats
        const branchStatsMap = {};
        
        allStudents.forEach(s => {
            const b = (s.branch || 'Common / No Branch').toUpperCase();
            if (!branchStatsMap[b]) branchStatsMap[b] = { total: 0, unpaid: 0, paid: 0 };
            branchStatsMap[b].total++;
        });

        unpaidReports.forEach(r => {
            const b = (r.student.branch || 'Common / No Branch').toUpperCase();
            if (branchStatsMap[b]) {
                branchStatsMap[b].unpaid++;
            }
        });

        // Calculate paid for each branch
        Object.keys(branchStatsMap).forEach(b => {
            branchStatsMap[b].paid = branchStatsMap[b].total - branchStatsMap[b].unpaid;
        });

        // 6. Paginate Results
        let paginatedReports = [];
        let totalPages = 0;

        if (limit === 'all') {
            paginatedReports = dueReports;
            totalPages = 1;
        } else {
            const startIndex = (parseInt(page) - 1) * parseInt(limit);
            const endIndex = startIndex + parseInt(limit);
            paginatedReports = dueReports.slice(startIndex, endIndex);
            totalPages = Math.ceil(totalStudentsWithDues / parseInt(limit));
        }

        res.json({
            students: paginatedReports,
            total: totalStudentsWithDues, // Total students matching filters AND having dues
            stats: {
                totalStudents: totalStudentsWithDues, // Kept for backward compatibility (Pending Count)
                totalEnrolled, // New: Total matching filters
                paidStudents, // New: Total matching filters - Pending
                unpaidStudents: totalStudentsWithDues, // New: Alias for clarity
                totalPendingItems,
                totalPendingAmount,
                impactedCourses,
                branchStats: branchStatsMap
            },
            page: parseInt(page),
            totalPages: totalPages
        });

    } catch (error) {
        console.error('[Dues Report] Error:', error);
        res.status(500);
        throw new Error(`Failed to calculate dues: ${error.message}`);
    }
});

module.exports = { getStudentDues };
