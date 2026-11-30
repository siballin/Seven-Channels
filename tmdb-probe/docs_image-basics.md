For AI agents: the docs index is at https://developer.themoviedb.org/llms.txt. Append .md to any documentation page URL to get its markdown version.

Jump to Content

[](/docs)[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)

v3v4[ __Guides](/docs)[ __API Reference](/reference)

* * *

[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)[Log In](/login?redirect_uri=/docs/image-basics)[](/docs)

 __Guides

[Log In](/login?redirect_uri=/docs/image-basics)

v3

[ __Guides](/docs)[ __API Reference](/reference)

Basics

## THE BASICS

  * [Getting Started](/docs/getting-started)
  * [FAQ](/docs/faq)
  * [Popularity & Trending](/docs/popularity-and-trending)
  * [Roadmap](/docs/roadmap)
  * [Wrappers & Libraries](/docs/wrappers-and-libraries)



## AUTHENTICATION

  * [Application](/docs/authentication-application)
  * [User](/docs/authentication-user)
  * [Guest Sessions](/docs/authentication-guest-sessions)



## USING THE API

  * [Append To Response](/docs/append-to-response)
  * [Daily ID Exports](/docs/daily-id-exports)
  * [Errors](/docs/errors)
  * [Finding Data](/docs/finding-data)
  * [JSON & JSONP](/docs/json-and-jsonp)
  * [Languages](/docs/languages)
  * [Rate Limiting](/docs/rate-limiting)
  * [Regions](/docs/region-support)
  * [Search & Query For Details](/docs/search-and-query-for-details)
  * [Tracking Changes](/docs/tracking-content-changes)



## Images

  * [Basics](/docs/image-basics)
  * [Languages](/docs/image-languages)



Powered by [](https://readme.com?ref_src=hub&project=themoviedb)

  1. Images



# Basics

How to build an image URL.

You'll notice that movie, TV and person objects contain references to different file paths. In order to generate a fully working image URL, you'll need 3 pieces of data. Those pieces are a `base_url`, a `file_size` and a `file_path`.

The first two pieces can be retrieved by calling the [/configuration](/reference-link/configuration-details) API and the third is the file path you're wishing to grab on a particular media object. Here's what a full image URL looks like if the poster_path of `/1E5baAaEse26fej7uHcjOgEE2t2.jpg` was returned for a movie, and you were looking for the w500 size:

Example
    
    
    https://image.tmdb.org/t/p/w500/1E5baAaEse26fej7uHcjOgEE2t2.jpg

Company and network logos are available in two formats, SVG and PNG. All of the `logo_path` fields will return a .png. This is to maintain backwards compatibility since SVG support was added after the fact.

When looking at the image methods there is a new field called `file_type` that will show you the original version of the asset that was uploaded. For SVG's, you should call the original image size since we don't resize them. If you prefer to grab PNG's, you can call any size you wish just like normal.

Take for instance Netflix's logo (`wwemzKWzjKYJFfCeiB57q3r4Bcm.svg`), you can call any of the following:

Example
    
    
    https://image.tmdb.org/t/p/original/wwemzKWzjKYJFfCeiB57q3r4Bcm.svg
    https://image.tmdb.org/t/p/original/wwemzKWzjKYJFfCeiB57q3r4Bcm.png
    https://image.tmdb.org/t/p/w500/wwemzKWzjKYJFfCeiB57q3r4Bcm.png

 __Updated about 1 year ago

* * *

[Tracking Changes](/docs/tracking-content-changes)[Languages](/docs/image-languages)

Copy Page
