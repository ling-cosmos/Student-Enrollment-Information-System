<?php
/**
 * Deterministic, read-only assistant for SEIS.
 *
 * The assistant maps natural-language questions to an allow-list of fixed,
 * parameterized queries. It never accepts SQL and never changes application
 * records.
 */

function chatbotNormalizeMessage(string $message): string {
    return strtolower(trim((string) preg_replace('/\s+/', ' ', $message)));
}

function chatbotResolveIntent(string $message): array {
    $normalized = chatbotNormalizeMessage($message);
    $studentNo = null;
    if (preg_match('/\b(?:[a-z]{1,6}-)?\d{2,4}-\d{2,8}\b/i', $message, $matches)) {
        $studentNo = strtoupper($matches[0]);
    }

    if (preg_match('/\b(how|where)\b.*\b(add|enroll|view|find|manage|report|setting)/', $normalized)
        || preg_match('/\b(go to|open|take me to)\b/', $normalized)) {
        return ['intent' => 'navigation'];
    }
    if (preg_match('/\b(delete|remove|drop|deactivate|change|update|edit)\b/', $normalized)
        || preg_match('/^(add|enroll|create)\b/', $normalized)) {
        return ['intent' => 'unsupported_action'];
    }
    if ($studentNo && preg_match('/\b(find|search|locate|lookup|profile|student)\b/', $normalized)) {
        return ['intent' => 'find_student', 'student_no' => $studentNo];
    }
    if (preg_match('/\b(hello|hi|hey|good morning|good afternoon)\b/', $normalized)) {
        return ['intent' => 'greeting'];
    }
    if (preg_match('/\b(privacy|private|data|secure|security)\b/', $normalized)) {
        return ['intent' => 'privacy'];
    }
    if (preg_match('/\b(help|what can you do|examples|commands)\b/', $normalized)) {
        return ['intent' => 'help'];
    }
    if (preg_match('/\b(almost full|nearly full|near capacity|capacity warning|available seats|full courses)\b/', $normalized)) {
        return ['intent' => 'capacity'];
    }
    if (preg_match('/\b(enrollment summary|enrollment statistics|enrollment stats|current enrollments|how many enrolled)\b/', $normalized)) {
        return ['intent' => 'enrollment_summary'];
    }
    if (preg_match('/\b(current term|active term|current semester|active semester|academic term)\b/', $normalized)) {
        return ['intent' => 'current_term'];
    }
    if (preg_match('/\b(how many|number of|total)\b.*\bstudents?\b/', $normalized)) {
        return ['intent' => 'total_students'];
    }
    if (preg_match('/\b(how many|number of|total|active)\b.*\bcourses?\b/', $normalized)) {
        return ['intent' => 'active_courses'];
    }
    return ['intent' => 'fallback'];
}

function chatbotResult(string $intent, string $reply, array $links = [], array $suggestions = []): array {
    return compact('intent', 'reply', 'links', 'suggestions');
}

function chatbotDefaultSuggestions(): array {
    return [
        'Show enrollment summary',
        'Which courses are almost full?',
        'How many students are there?',
    ];
}

function chatbotActiveSemester(PDO $pdo): ?array {
    $stmt = $pdo->query(
        "SELECT sem.id, sem.name, ay.year_label
         FROM semesters sem
         JOIN academic_years ay ON ay.id = sem.academic_year_id
         WHERE sem.is_active = 1
         ORDER BY sem.start_date DESC
         LIMIT 1"
    );
    $semester = $stmt->fetch();
    return $semester ?: null;
}

function chatbotNavigationAnswer(string $message, string $role): array {
    $normalized = chatbotNormalizeMessage($message);
    $canEditRecords = in_array($role, ['admin', 'registrar'], true);
    $isAdmin = $role === 'admin';

    if (str_contains($normalized, 'add') && str_contains($normalized, 'student')) {
        if (!$canEditRecords) {
            return chatbotResult('navigation', 'Your viewer account cannot add students. You can still open the student list.', [
                ['label' => 'View students', 'url' => BASE_URL . '/admin/students/view.php'],
            ]);
        }
        return chatbotResult('navigation', 'Open Add Student and complete the required student information.', [
            ['label' => 'Add student', 'url' => BASE_URL . '/admin/students/add.php'],
        ]);
    }
    if (str_contains($normalized, 'enroll')) {
        if (!$canEditRecords) {
            return chatbotResult('navigation', 'Your viewer account cannot create enrollments. You can review current enrollments instead.', [
                ['label' => 'View enrollments', 'url' => BASE_URL . '/admin/enrollment/view.php'],
            ]);
        }
        return chatbotResult('navigation', 'Open Enroll Student, choose a student, course, and semester, then review the enrollment before saving.', [
            ['label' => 'Enroll student', 'url' => BASE_URL . '/admin/enrollment/enroll.php'],
        ]);
    }
    if (str_contains($normalized, 'user') || str_contains($normalized, 'account')) {
        if (!$isAdmin) {
            return chatbotResult('navigation', 'Only administrators can manage system accounts.');
        }
        return chatbotResult('navigation', 'You can manage roles, status, and passwords from Manage Users.', [
            ['label' => 'Manage users', 'url' => BASE_URL . '/admin/users/manage.php'],
        ]);
    }
    if (str_contains($normalized, 'report')) {
        return chatbotResult('navigation', 'SEIS provides student, enrollment, and course reports.', [
            ['label' => 'Enrollment report', 'url' => BASE_URL . '/admin/reports/enrollment.php'],
            ['label' => 'Student report', 'url' => BASE_URL . '/admin/reports/students.php'],
        ]);
    }
    if (str_contains($normalized, 'course')) {
        return chatbotResult('navigation', 'Open the course list to review course details and capacity.', [
            ['label' => 'View courses', 'url' => BASE_URL . '/admin/courses/view.php'],
        ]);
    }
    if (str_contains($normalized, 'student')) {
        return chatbotResult('navigation', 'Open the student list to search and review student profiles.', [
            ['label' => 'View students', 'url' => BASE_URL . '/admin/students/view.php'],
        ]);
    }
    return chatbotResult('navigation', 'I can guide you to students, enrollments, courses, reports, and—if your role permits—system settings.', [], chatbotDefaultSuggestions());
}

function chatbotAnswer(PDO $pdo, array $account, string $message): array {
    $resolved = chatbotResolveIntent($message);
    $intent = $resolved['intent'];
    $role = $account['role'] ?? 'viewer';

    if ($intent === 'greeting') {
        return chatbotResult($intent, 'Hello! I am the SEIS read-only assistant. I can summarize enrollment, check course capacity, locate approved pages, and help authorized staff find a student by exact student number.', [], chatbotDefaultSuggestions());
    }
    if ($intent === 'help') {
        return chatbotResult($intent, 'Try asking for the current enrollment summary, total students, active courses, near-capacity courses, or directions to a SEIS page. Registrar and admin accounts can also look up an exact student number.', [], chatbotDefaultSuggestions());
    }
    if ($intent === 'privacy') {
        return chatbotResult($intent, 'Your questions stay inside this SEIS installation. The assistant uses approved read-only queries, does not send records to an external AI service, and never returns passwords, addresses, phone numbers, birthdates, or student photos.');
    }
    if ($intent === 'unsupported_action') {
        return chatbotResult($intent, 'I cannot add, edit, enroll, drop, deactivate, or delete records. I can explain where an authorized user can perform those actions.');
    }
    if ($intent === 'navigation') {
        return chatbotNavigationAnswer($message, $role);
    }
    if ($intent === 'current_term') {
        $semester = chatbotActiveSemester($pdo);
        if (!$semester) return chatbotResult($intent, 'No active semester is configured. An administrator can activate one in Semester Settings.');
        return chatbotResult($intent, 'The active term is ' . $semester['year_label'] . ' · ' . $semester['name'] . '.', [
            ['label' => 'View dashboard', 'url' => BASE_URL . '/admin/dashboard.php?semester_id=' . (int)$semester['id']],
        ]);
    }
    if ($intent === 'total_students') {
        $total = (int)$pdo->query('SELECT COUNT(*) FROM students')->fetchColumn();
        $active = (int)$pdo->query("SELECT COUNT(*) FROM students WHERE status = 'Active'")->fetchColumn();
        return chatbotResult($intent, 'SEIS has ' . number_format($total) . ' student record' . ($total === 1 ? '' : 's') . ', including ' . number_format($active) . ' active student' . ($active === 1 ? '' : 's') . '.', [
            ['label' => 'View students', 'url' => BASE_URL . '/admin/students/view.php'],
        ]);
    }
    if ($intent === 'active_courses') {
        $total = (int)$pdo->query('SELECT COUNT(*) FROM courses WHERE is_active = 1')->fetchColumn();
        return chatbotResult($intent, 'There ' . ($total === 1 ? 'is ' : 'are ') . number_format($total) . ' active course' . ($total === 1 ? '' : 's') . '.', [
            ['label' => 'View courses', 'url' => BASE_URL . '/admin/courses/view.php'],
        ]);
    }
    if ($intent === 'enrollment_summary') {
        $semester = chatbotActiveSemester($pdo);
        if (!$semester) return chatbotResult($intent, 'I cannot prepare an enrollment summary because no active semester is configured.');
        $stmt = $pdo->prepare(
            "SELECT COUNT(*) AS enrollment_count,
                    COUNT(DISTINCT student_id) AS student_count,
                    COUNT(DISTINCT course_id) AS course_count
             FROM enrollments
             WHERE status = 'Enrolled' AND semester_id = ?"
        );
        $stmt->execute([(int)$semester['id']]);
        $summary = $stmt->fetch();
        $reply = $semester['year_label'] . ' · ' . $semester['name'] . ' has '
            . number_format((int)$summary['enrollment_count']) . ' active enrollment record(s) across '
            . number_format((int)$summary['student_count']) . ' student(s) and '
            . number_format((int)$summary['course_count']) . ' course(s).';
        return chatbotResult($intent, $reply, [
            ['label' => 'View enrollments', 'url' => BASE_URL . '/admin/enrollment/view.php?semester_id=' . (int)$semester['id']],
        ]);
    }
    if ($intent === 'capacity') {
        $semester = chatbotActiveSemester($pdo);
        if (!$semester) return chatbotResult($intent, 'I cannot check course capacity because no active semester is configured.');
        $stmt = $pdo->prepare(
            "SELECT c.course_code, c.course_name, c.capacity, COUNT(e.id) AS enrolled_count
             FROM courses c
             LEFT JOIN enrollments e ON e.course_id = c.id
                AND e.semester_id = ? AND e.status = 'Enrolled'
             WHERE c.is_active = 1 AND c.capacity > 0
             GROUP BY c.id, c.course_code, c.course_name, c.capacity
             HAVING COUNT(e.id) / c.capacity >= .8
             ORDER BY (COUNT(e.id) / c.capacity) DESC, c.course_code
             LIMIT 5"
        );
        $stmt->execute([(int)$semester['id']]);
        $courses = $stmt->fetchAll();
        if (!$courses) {
            return chatbotResult($intent, 'No active course is at or above 80% capacity for ' . $semester['year_label'] . ' · ' . $semester['name'] . '.');
        }
        $items = array_map(function (array $course): string {
            $percent = (int)round(((int)$course['enrolled_count'] / max(1, (int)$course['capacity'])) * 100);
            return $course['course_code'] . ' — ' . $course['enrolled_count'] . '/' . $course['capacity'] . ' (' . $percent . '%)';
        }, $courses);
        return chatbotResult($intent, 'Courses at or above 80% capacity: ' . implode('; ', $items) . '.', [
            ['label' => 'View course report', 'url' => BASE_URL . '/admin/reports/courses.php'],
        ]);
    }
    if ($intent === 'find_student') {
        if (!in_array($role, ['admin', 'registrar'], true)) {
            return chatbotResult($intent, 'Your viewer account cannot use student lookup. This protects individual student records.');
        }
        $stmt = $pdo->prepare('SELECT id, student_no, first_name, last_name, status FROM students WHERE student_no = ? LIMIT 1');
        $stmt->execute([$resolved['student_no']]);
        $student = $stmt->fetch();
        if (!$student) return chatbotResult($intent, 'No student was found with number ' . $resolved['student_no'] . '.');
        return chatbotResult($intent, $student['student_no'] . ' belongs to ' . $student['first_name'] . ' ' . $student['last_name'] . '. Status: ' . $student['status'] . '.', [
            ['label' => 'Open student profile', 'url' => BASE_URL . '/admin/students/profile.php?id=' . (int)$student['id']],
        ]);
    }

    return chatbotResult('fallback', 'I did not understand that yet. I can answer read-only questions about students, courses, the active term, enrollment, capacity, and SEIS navigation.', [], chatbotDefaultSuggestions());
}
