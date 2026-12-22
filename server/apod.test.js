import assert from 'node:assert/strict'
import { getApodToday, parseApodHtml } from './apod.js'

assert.throws(() => parseApodHtml('<div class="other"></div>'), /没有主图/)

const imageHtml = `
<div class="media-detail-hero__media">
  <a href="https://science.nasa.gov/image-article/apod-2026-october-12-jupiter-and-the-moons/">
    <img src="https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/october/JupiterMoons_Upreti_3105.jpg?w=0&amp;h=0&amp;fit=clip" alt="moons" />
  </a>
</div>
<h2 class="display-48 margin-top-0 margin-bottom-3">Jupiter and the Moons</h2>
<table><tr><th>Date:</th><td>October 12, 2026</td></tr></table>
`
const parsedImage = parseApodHtml(imageHtml)
assert.equal(parsedImage.title, 'Jupiter and the Moons')
assert.equal(parsedImage.date, 'October 12, 2026')
assert.equal(parsedImage.mediaType, 'image')
assert.match(parsedImage.imageUrl, /JupiterMoons_Upreti_3105\.jpg\?w=2048$/)
assert.match(parsedImage.archiveUrl, /ap261012\.html$/)
assert.doesNotMatch(parsedImage.imageUrl, /nasa-logo/)

const videoHtml = `
<div class="media-detail-hero__media margin-bottom-6">
  <figure class="wp-block-embed is-type-video is-provider-youtube">
    <iframe title="Gaia" src="https://www.youtube.com/embed/_3pqiS2mtrI?feature=oembed"></iframe>
  </figure>
</div>
<h2 class="display-48 margin-top-0 margin-bottom-3">Stars Dance and Sing with Gaia</h2>
<table><tr><th>Date:</th><td>December 22, 2026</td></tr></table>
<meta property="og:image" content="https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/june/eagle.jpg?w=960&amp;h=1024&amp;fit=clip" />
`
const parsedVideo = parseApodHtml(videoHtml)
assert.equal(parsedVideo.title, 'Stars Dance and Sing with Gaia')
assert.equal(parsedVideo.mediaType, 'video')
assert.equal(parsedVideo.videoUrl, 'https://www.youtube.com/watch?v=_3pqiS2mtrI')
assert.ok(parsedVideo.imageUrl, 'video day needs a poster image')
assert.doesNotMatch(parsedVideo.imageUrl, /nasa-logo/)

const live = await getApodToday({ force: true })
assert.ok(live.imageUrl || live.videoUrl, 'missing media')
assert.ok(live.title && live.title !== 'NASA Science', `bad title: ${live.title}`)
if (live.imageUrl) {
  const image = await fetch(live.imageUrl)
  assert.equal(image.status, 200)
  assert.match(image.headers.get('content-type') || '', /image\//)
}
console.log(JSON.stringify({
  title: live.title,
  mediaType: live.mediaType,
  imageUrl: live.imageUrl,
  videoUrl: live.videoUrl,
  pageUrl: live.pageUrl,
}, null, 2))
