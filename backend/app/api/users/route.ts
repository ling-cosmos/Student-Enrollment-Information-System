import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
export async function GET(request:NextRequest){try{const{admin}=await apiUser(request,["admin"]);const{data,error}=await admin.from("profiles").select("*").order("created_at",{ascending:false});if(error)throw error;return Response.json(data)}catch(error){return apiError(error)}}
export async function POST(request: NextRequest) {
  try {
    const {admin} = await apiUser(request, ["admin"]);
    const body = await request.json();
    if (!["admin","registrar","viewer","student"].includes(body.role)) throw new Error("Choose a valid role");
    if (body.role === "student") {
      const {data,error} = await admin.from("students").select("id,email").eq("student_no",body.student_no).maybeSingle();
      if (error) throw error;
      if (!data || data.email.toLowerCase() !== String(body.email).trim().toLowerCase())
        throw new Error("Student number and email must match an existing student record.");
      const linked = await admin.from("profiles").select("id").eq("student_id", data.id).maybeSingle();
      if (linked.error) throw linked.error;
      if (linked.data) throw new Error("This student already has an account.");
    }
    const {data,error} = await admin.auth.admin.createUser({
      email:body.email,password:body.password,email_confirm:true,
      app_metadata:{seis_role:body.role,student_no:body.student_no},
      user_metadata:{username:body.username,full_name:body.full_name}
    });
    if (error || !data.user) throw error || new Error("User creation failed");
    // Existing installations can provision staff before the portal migration is applied.
    if (body.role !== "student") {
      const update = await admin.from("profiles").update({role:body.role}).eq("id",data.user.id);
      if (update.error) throw update.error;
    }
    return Response.json({id:data.user.id},{status:201});
  } catch(error) { return apiError(error); }
}
export async function PATCH(request:NextRequest) {
  try {
    const {auth,user} = await apiUser(request,["admin"]);
    const {id,role,is_active,student_no} = await request.json();
    if (id === user.id && (is_active === false || (role && role !== "admin")))
      throw new Error("You cannot remove your own administrator access");
    const update: {role?:string;student_id?:number|null;is_active?:boolean} = {};
    if (role !== undefined) {
      if (!["admin","registrar","viewer","student"].includes(role)) throw new Error("Invalid role");
      update.role = role;
      update.student_id = null;
      if (role === "student") {
        const account = await auth.from("profiles").select("email").eq("id",id).single();
        const student = await auth.from("students").select("id,email").eq("student_no",student_no).single();
        if (!account.data || !student.data || account.data.email.toLowerCase() !== student.data.email.toLowerCase())
          throw new Error("Student number and account email must match the same student record.");
        update.student_id = student.data.id;
      }
    }
    if (typeof is_active === "boolean") update.is_active = is_active;
    const {data,error} = await auth.from("profiles").update(update).eq("id",id).select().single();
    if (error) throw error;
    return Response.json(data);
  } catch(error) { return apiError(error); }
}
