export type Role = "admin" | "registrar" | "viewer" | "student";
export type StudentStatus = "Active" | "Inactive" | "Graduated" | "Dropped";
export type EnrollmentStatus = "Enrolled" | "Dropped" | "Completed";

export type Profile = {
  id: string;
  username: string;
  full_name: string;
  email: string;
  role: Role;
  is_active: boolean;
  last_login: string | null;
  created_at: string;
};

export type Student = {
  id: number;
  student_no: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  email: string;
  phone: string | null;
  birthdate: string | null;
  gender: "Male" | "Female" | "Other" | null;
  address: string | null;
  photo_url: string | null;
  status: StudentStatus;
  created_at: string;
  updated_at: string;
};

export type Course = {
  id: number;
  course_code: string;
  course_name: string;
  units: number;
  capacity: number;
  description: string | null;
  is_active: boolean;
  created_at: string;
};
