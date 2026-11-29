import 'server-only'

export function supportEmail() {
  for (const value of [process.env.SUPPORT_EMAIL, process.env.EMAIL_FROM, process.env.MAIL_FROM]) {
    const mailbox = value?.trim().replace(/^["']|["']$/g, '')
    const address = mailbox?.match(/<([^<>]+)>$/)?.[1]?.trim() ?? mailbox
    if (address && /^[^\s@<>?,;#&]+@[^\s@<>?,;#&]+\.[^\s@<>?,;#&]+$/.test(address)) return address
  }
  return ''
}
