// Who sees «Помощник» in the menu (INK-542, owner 14.12.2026: «только в неё, для администратора… только для нас»).
// The menu follows the account's email so the shell makes no extra request; the server checks the same list
// (app.helper.allowed-emails) on every call and answers 403 to anyone else.
export const HELPER_MENU_EMAILS: readonly string[] = ['admin@epharm.kz']

export function helperMenuFor(email: string | null | undefined): boolean {
  return !!email && HELPER_MENU_EMAILS.includes(email.trim().toLowerCase())
}
