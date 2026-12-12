import type { Profile } from "./lib";
type Role = Profile["role"];
type Entry = {group:string; label:string; path:string; roles:Role[]};
const readers: Role[] = ["admin","registrar","viewer"];
const staff: Role[] = ["admin","registrar"];
const admin: Role[] = ["admin"];
const student: Role[] = ["student"];
function link(group:string,label:string,path:string,roles:Role[]):Entry {
  return {group,label,path,roles};
}
export const navigation = [
  link("Main","Dashboard","/dashboard",[...readers,"student"]),
  link("Students","All Students","/students",readers),
  link("Students","Add Student","/students/add",staff),
  link("Enrollment","Enroll Student","/enrollments/add",staff),
  link("Enrollment","Current Enrolled","/enrollments/current",readers),
  link("Enrollment","History","/enrollments/history",readers),
  link("Courses","All Courses","/courses",readers),
  link("Courses","Add Course","/courses/add",admin),
  ...["Students","Enrollment","Courses"].map(label=>link("Reports",label,"/reports/"+label.toLowerCase(),readers)),
  link("Reports","Student Enrollment","/reports/student-enrollment",admin),
  link("System","Manage Users","/users",admin),
  link("System","Add User","/users/add",admin),
  link("System","Academic Years","/settings/years",admin),
  link("System","Semesters","/settings/semesters",admin),
  link("System","Account Security","/security",admin),
  link("My Academics","Request Enrollment","/my/enroll",student),
  link("My Academics","My Courses","/my/courses",student),
  link("My Academics","My Grades","/my/grades",student),
  link("My Academics","Enrollment History","/my/history",student),
  link("Account","My Profile","/my/profile",student),
  link("Account","Change Password","/my/password",student),
];
export const routesFor = (role:Role) => navigation.filter(entry => entry.roles.includes(role));
