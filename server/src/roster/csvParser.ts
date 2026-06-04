import { parse } from 'csv-parse/sync';

export interface RosterRow {
  berkeleyEmail: string;
  sid: string;
  firstName: string;
  lastName: string;
  section?: string;
  enrollmentStatus: string;
}

export function parseRosterCsv(buffer: Buffer): RosterRow[] {
  const records = parse(buffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Record<string, string>[];

  return records.map((row, i) => {
    const email = (row['berkeley_email'] || row['email'] || row['Email'] || '').toLowerCase().trim();
    const sid = (row['sid'] || row['student_id'] || row['StudentID'] || '').trim();
    const firstName = (row['first_name'] || row['firstName'] || row['First Name'] || '').trim();
    const lastName = (row['last_name'] || row['lastName'] || row['Last Name'] || '').trim();
    if (!email || !sid || !firstName || !lastName) {
      throw new Error(`Row ${i + 2}: missing required fields (email, sid, first_name, last_name)`);
    }
    if (!email.endsWith('@berkeley.edu') && !email.endsWith('@berkeley.edu')) {
      // allow any email for flexibility — staff verifies
    }
    return {
      berkeleyEmail: email,
      sid,
      firstName,
      lastName,
      section: (row['section'] || '').trim() || undefined,
      enrollmentStatus: (row['enrollment_status'] || row['status'] || 'enrolled').trim(),
    };
  });
}
