const APOD_PAGE = 'https://science.nasa.gov/apod/'
const NASA_API = 'https://api.nasa.gov/planetary/apod'
const IMAGES_API = 'https://images-api.nasa.gov/search'
const PAGE_UA = 'Mozilla/5.0 (compatible; MoyunNav/1.0; +https://nav.xxznote.eu.org/)'

const GALLERY_QUERIES = ['nebula', 'galaxy', 'jupiter', 'saturn', 'earth', 'mars', 'hubble', 'moon', 'orion']

let apodCache = null
let galleryCache = []

function isPlaceholder(url) {
  if (!url || typeof url !== 'string') return true
  return (
    /\/calendar\//i.test(url) ||
    /\/S_[^/]+\.(jpg|jpeg|png)/i.test(url) ||
    /nasa-logo/i.test(url) ||
    /wp-content\/themes\/nasa-child\/assets\/images/i.test(url) ||
    /gravatar\.com\//i.test(url) ||
    /favicon/i.test(url)
  )
}

function decodeHtml(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

function easternDate(offsetDays = 0) {
  const now = new Date(Date.now() - offsetDays * 24 * 60 * 60 * 1000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

function apodArchiveLink(dateText) {
  const parsed = dateText ? new Date(`${dateText} 12:00:00 GMT`) : null
  const iso = parsed && !Number.isNaN(parsed.getTime())
    ? parsed.toISOString().slice(0, 10)
    : easternDate(0)
  const [year, month, day] = iso.split('-')
  return `https://apod.nasa.gov/apod/ap${year.slice(2)}${month}${day}.html`
}

function youtubeIdFromUrl(url) {
  if (!url) return ''
  const match = String(url).match(
    /(?:youtube\.com\/(?:embed\/|shorts\/|watch\?v=)|youtu\.be\/)([\w-]{6,})/i,
  )
  return match?.[1] || ''
}

function youtubePoster(videoId) {
  return `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
}

function youtubeWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${videoId}`
}

function extractMeta(html) {
  const title = decodeHtml(
    (html.match(/<h2 class="display-48[^"]*"[^>]*>([^<]+)<\/h2>/i)
      || html.match(/<h1 class="display-48[^"]*"[^>]*>([^<]+)<\/h1>/i)
      || [])[1] || '',
  ) || 'Astronomy Picture of the Day'
  const pageUrl = decodeHtml(
    (html.match(/href="(https:\/\/science\.nasa\.gov\/image-article\/apod-[^"]+)"/i) || [])[1] || '',
  ) || APOD_PAGE
  const dateText = decodeHtml(
    (html.match(/Date:[\s\S]{0,240}?([A-Za-z]+\s+\d{1,2},\s+\d{4})/i) || [])[1] || '',
  )
  return { title, pageUrl, dateText }
}

function pickOgImage(html) {
  const candidates = [
    ...(html.matchAll(/property="og:image(?::secure_url)?"[^>]*content="([^"]+)"/gi)),
    ...(html.matchAll(/content="([^"]+)"[^>]*property="og:image(?::secure_url)?"/gi)),
    ...(html.matchAll(/"contentUrl"\s*:\s*"(https:[^"]+assets\.science\.nasa\.gov[^"]+\.(?:jpe?g|png|webp)[^"]*)"/gi)),
  ].map((match) => decodeHtml(match[1]))
  const raw = candidates.find((url) => !isPlaceholder(url.split('?')[0]))
  if (!raw) return ''
  const base = raw.split('?')[0]
  return /\.(jpe?g|png|webp)$/i.test(base) ? `${base}?w=2048` : raw
}

function heroMediaBlock(html) {
  return html.match(/class="[^"]*media-detail-hero__media[^"]*"[\s\S]{0,8000}?<\/div>/i)?.[0]
    || html.match(/media-detail-hero__media[\s\S]{0,6000}?<\/div>\s*<\/div>/i)?.[0]
    || html.match(/media-detail-hero__media[\s\S]{0,6000}/i)?.[0]
    || ''
}

export function parseApodHtml(html) {
  const block = heroMediaBlock(html)
  if (!block) throw new Error('APOD 页面没有主图')

  const { title, pageUrl, dateText } = extractMeta(html)
  const youtubeId = youtubeIdFromUrl(
    (block.match(/src="(https?:\/\/(?:www\.)?youtube\.com\/[^"]+)"/i)
      || html.match(/src="(https?:\/\/(?:www\.)?youtube\.com\/embed\/[^"]+)"/i)
      || [])[1] || '',
  )

  const sources = [...block.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((match) => decodeHtml(match[1]))
  const rawImage = sources.find((url) => !isPlaceholder(url.split('?')[0])) || pickOgImage(html)

  if (youtubeId) {
    // Prefer the YouTube poster on video days — og:image on science.nasa.gov/apod/
    // is sometimes a stale featured still unrelated to today's embed.
    const imageUrl = youtubePoster(youtubeId)
    return {
      imageUrl,
      videoUrl: youtubeWatchUrl(youtubeId),
      pageUrl: APOD_PAGE,
      title,
      date: dateText,
      source: 'apod',
      mediaType: 'video',
      archiveUrl: apodArchiveLink(dateText),
    }
  }

  if (!rawImage) throw new Error('APOD 页面返回的是占位图')
  const base = rawImage.split('?')[0]
  const imageUrl = /\.(jpe?g|png|webp)$/i.test(base) ? `${base}?w=2048` : rawImage
  return {
    imageUrl,
    pageUrl,
    title,
    date: dateText,
    source: 'apod',
    mediaType: 'image',
    archiveUrl: apodArchiveLink(dateText),
  }
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': PAGE_UA, Accept: 'text/html,application/json' },
    redirect: 'follow',
  })
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`)
  return response.text()
}

async function apodFromPage() {
  const html = await fetchText(APOD_PAGE)
  return parseApodHtml(html)
}

async function apodFromApi() {
  const key = process.env.NASA_API_KEY || 'DEMO_KEY'
  for (let offset = 0; offset < 6; offset += 1) {
    const date = easternDate(offset)
    const url = `${NASA_API}?api_key=${encodeURIComponent(key)}&date=${date}&thumbs=true`
    let payload
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': PAGE_UA } })
      if (!response.ok) continue
      payload = await response.json()
    } catch {
      continue
    }

    if (payload.media_type === 'video') {
      const videoId = youtubeIdFromUrl(payload.url)
      const imageUrl = payload.thumbnail_url || (videoId ? youtubePoster(videoId) : '')
      if (isPlaceholder(imageUrl) && !videoId) continue
      return {
        imageUrl: imageUrl || youtubePoster(videoId),
        videoUrl: videoId ? youtubeWatchUrl(videoId) : payload.url,
        pageUrl: APOD_PAGE,
        title: payload.title || 'Astronomy Picture of the Day',
        date: payload.date || date,
        source: 'apod',
        mediaType: 'video',
        archiveUrl: apodArchiveLink(payload.date || date),
      }
    }

    const candidate = payload.hdurl || payload.url
    if (isPlaceholder(candidate)) continue
    return {
      imageUrl: candidate,
      pageUrl: APOD_PAGE,
      title: payload.title || 'Astronomy Picture of the Day',
      date: payload.date || date,
      source: 'apod',
      mediaType: 'image',
      archiveUrl: apodArchiveLink(payload.date || date),
    }
  }
  throw new Error('NASA API 没有可用的每日图片')
}

export async function getApodToday({ force = false } = {}) {
  if (!force && apodCache && apodCache.expires > Date.now()) return apodCache.value
  let value
  let pageError
  try {
    value = await apodFromPage()
  } catch (error) {
    pageError = error
  }
  if (!value) {
    try {
      value = await apodFromApi()
    } catch (error) {
      const reason = pageError ? `${pageError.message}; ${error.message}` : error.message
      throw new Error(reason)
    }
  }
  apodCache = { expires: Date.now() + 3 * 60 * 60 * 1000, value }
  return value
}

export function apodRss(item) {
  const title = escapeXml(item.title || 'Astronomy Picture of the Day')
  const image = escapeXml(item.imageUrl)
  const link = escapeXml(item.archiveUrl || apodArchiveLink(item.date))
  const page = escapeXml(item.pageUrl || APOD_PAGE)
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Astronomy Picture of the Day</title>
    <link>${page}</link>
    <description>NASA APOD via science.nasa.gov</description>
    <item>
      <title>${title}</title>
      <link>${link}</link>
      <description><![CDATA[<img src="${image}" alt="${title}" />]]></description>
    </item>
  </channel>
</rss>`
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function largeAsset(href) {
  if (!href) return ''
  return href.replace(/~(thumb|small|medium)\.(jpg|jpeg|png)/i, '~large.$2')
}

export async function getRandomNasaImage() {
  if (galleryCache.length === 0) {
    const query = GALLERY_QUERIES[Math.floor(Math.random() * GALLERY_QUERIES.length)]
    const response = await fetch(`${IMAGES_API}?q=${encodeURIComponent(query)}&media_type=image`, {
      headers: { Accept: 'application/json', 'User-Agent': PAGE_UA },
    })
    if (!response.ok) throw new Error(`Gallery HTTP ${response.status}`)
    const payload = await response.json()
    const items = payload?.collection?.items || []
    galleryCache = items
      .map((item) => {
        const meta = item.data?.[0] || {}
        const preview = item.links?.find((link) => link.render === 'image')?.href || item.links?.[0]?.href
        const imageUrl = largeAsset(preview)
        if (!imageUrl || isPlaceholder(imageUrl)) return null
        return {
          imageUrl,
          pageUrl: meta.nasa_id ? `https://images.nasa.gov/details/${meta.nasa_id}` : 'https://images.nasa.gov/',
          title: meta.title || 'NASA Image Library',
          nasaId: meta.nasa_id || '',
          source: 'gallery',
        }
      })
      .filter(Boolean)
  }
  if (galleryCache.length === 0) throw new Error('Gallery: no image')
  const index = Math.floor(Math.random() * galleryCache.length)
  return galleryCache.splice(index, 1)[0]
}
