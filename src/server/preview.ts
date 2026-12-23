/** Messengers need an absolute preview image, and the address of the site is known only at run time. */
export function withAbsolutePreview(response: Response, origin: string): Response {
  if (!response.headers.get('content-type')?.includes('text/html')) return response
  return new HTMLRewriter()
    .on('meta[property="og:image"]', {
      element: (meta) => {
        meta.setAttribute('content', new URL(meta.getAttribute('content') ?? '/og.png', origin).href)
      },
    })
    .transform(response)
}
