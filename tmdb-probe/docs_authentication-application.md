For AI agents: the docs index is at https://developer.themoviedb.org/llms.txt. Append .md to any documentation page URL to get its markdown version.

Jump to Content

[](/docs)[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)

v3v4[ __Guides](/docs)[ __API Reference](/reference)

* * *

[OAS](https://developer.themoviedb.org/openapi)[Service Status](https://status.themoviedb.org)[Support](https://www.themoviedb.org/talk/category/5047958519c29526b50017d6)[Log In](/login?redirect_uri=/docs/authentication-application)[](/docs)

 __Guides

[Log In](/login?redirect_uri=/docs/authentication-application)

v3

[ __Guides](/docs)[ __API Reference](/reference)

Application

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

  1. AUTHENTICATION



# Application

The default way to authenticate.

Application level authentication would generally be considered the default way of authenticating yourself on the API. Version 3 is controlled by either a single query parameter, `api_key`, or by using your access token as a `Bearer` token. You can request an API key by logging in to your account on TMDB and clicking [here](https://www.themoviedb.org/settings/api).

#### 

Bearer Token

The default method to authenticate is with your access token. If you head into your account page, under the API settings section, you will see a new token listed called _API Read Access Token_. This token is expected to be sent along as an `Authorization` header. A simple cURL example using this method looks like the following:

cURL Example
    
    
    curl --request GET \
         --url 'https://api.themoviedb.org/3/movie/11' \
         --header 'Authorization: Bearer ACCESS_TOKEN'

Using the Bearer token has the added benefit of being a single authentication process that you can use across both the v3 and v4 methods. Both authentication methods provide the same level of access, and which one you choose is completely up to you.

__Updated about 1 year ago

* * *

[Wrappers & Libraries](/docs/wrappers-and-libraries)[User](/docs/authentication-user)

Copy Page

  *     * Bearer Token


