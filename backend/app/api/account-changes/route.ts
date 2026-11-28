import type {NextRequest} from "next/server";
import {apiUser,apiError} from "@/lib/api-auth";

export async function GET(request:NextRequest) {
  try {
    const {auth} = await apiUser(request,["admin"]);
    const {data,error} = await auth.from("account_changes").select("*").order("id",{ascending:false}).limit(50);
    if (error) throw error;
    return Response.json(data);
  } catch(error) {return apiError(error);}
}
