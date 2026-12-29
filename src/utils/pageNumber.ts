/** The page a passage is on in the Bibles the congregation uses, typed as "611" or "610-611". */

/** What's stored: just the number or range, whatever was typed around it ("(p. 610–611)" becomes
 *  "610-611"). Anything that isn't a plain number is kept as typed. Undefined when blank. */
export function normalizePageNumber(input: string | null | undefined): string | undefined {
  const text = (input ?? '')
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .trim()
    .replace(/^(?:pages?|pp?)\b\.?\s*(?=\d)|^pp?(?=\d)/i, '')
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1-')
  return text || undefined
}

/** A reference as the bulletin prints it: "Isaiah 50:4-11 (p. 611)". */
export function referenceWithPage(reference: string, pageNumber: string | undefined): string {
  return pageNumber ? `${reference} (p. ${pageNumber})` : reference
}

/** What the audience display shows: "Page 611", or "Pages 610-611". */
export function pageNumberLabel(pageNumber: string | undefined): string | undefined {
  if (!pageNumber) return undefined
  return `${/\d\s*[-,]\s*\d/.test(pageNumber) ? 'Pages' : 'Page'} ${pageNumber}`
}
