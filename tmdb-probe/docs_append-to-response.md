For AI agents: the docs index is at https://developer.themoviedb.org/llms.txt. Append .md to any documentation page URL to get its markdown version.

Jump to Content

[](/docs)[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)

v3v4[ __Guides](/docs)[ __API Reference](/reference)

* * *

[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)[Log In](/login?redirect_uri=/docs/append-to-response)[](/docs)

 __Guides

[Log In](/login?redirect_uri=/docs/append-to-response)

v3

[ __Guides](/docs)[ __API Reference](/reference)

Append To Response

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

  1. USING THE API



# Append To Response

`append_to_response` is an easy and efficient way to append extra requests to any top level namespace. The movie, TV show, TV season, TV episode and person detail methods all support a query parameter called `append_to_response`. This makes it possible to make sub requests within the same namespace in a single HTTP request. Each request will get appended to the response as a new JSON object.

Here's a quick example, let's assume you want the movie details and the videos for a movie. Usually you would think you have to issue two requests:

Examples
    
    
    curl --request GET \
         --url 'https://api.themoviedb.org/3/movie/11' \
         --header 'Authorization: Bearer ACCESS_TOKEN'
    
    curl --request GET \
         --url 'https://api.themoviedb.org/3/movie/11/videos' \
         --header 'Authorization: Bearer ACCESS_TOKEN'

But with `append_to_response` you can issue a single request:

Example
    
    
    curl --request GET \
         --url 'https://api.themoviedb.org/3/movie/11?append_to_response=videos' \
         --header 'Authorization: Bearer ACCESS_TOKEN'

Even more powerful, you can issue multiple requests, just comma separate the values:

Example
    
    
    curl --request GET \
         --url 'https://api.themoviedb.org/3/movie/11?append_to_response=videos,images' \
         --header 'Authorization: Bearer ACCESS_TOKEN'

> 📘
> 
> ### 
> 
> Note
> 
> Each method will still respond to whatever query parameters are supported by each individual request. This is worth pointing out specifically for images since your language parameter will filter images. This is where the `include_image_language` parameter can be useful as outlined in the [image language](/docs/image-languages) page.

__Updated about 1 year ago

* * *

[Guest Sessions](/docs/authentication-guest-sessions)[Daily ID Exports](/docs/daily-id-exports)

Copy Page
