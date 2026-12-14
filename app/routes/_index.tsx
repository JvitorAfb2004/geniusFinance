import { redirect } from "react-router";
import type { LoaderFunctionArgs } from "react-router";
import { getUserId } from "~/services/auth-direct.server";

export async function loader({ request }: LoaderFunctionArgs) {
  // Landing page removed: the root URL goes straight to login (or to the app when authenticated).
  const userId = await getUserId(request);
  return redirect(userId ? "/dashboard" : "/login");
}
