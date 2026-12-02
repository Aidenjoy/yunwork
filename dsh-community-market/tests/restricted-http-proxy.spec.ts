import http from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRestrictedHttpClient, resolveProxyForUrl } from '../src/network/restricted-http.js'

describe('resolveProxyForUrl', () => {
  it('bypasses proxy for loopback hosts even when HTTP_PROXY/ALL_PROXY are set', () => {
    const env = {
      HTTP_PROXY: 'http://127.0.0.1:7890',
      HTTPS_PROXY: 'http://127.0.0.1:7890',
      ALL_PROXY: 'socks5://127.0.0.1:7890',
    }
    expect(resolveProxyForUrl(new URL('http://127.0.0.1:8080/api'), env)).toBeUndefined()
    expect(resolveProxyForUrl(new URL('http://localhost:3000/api'), env)).toBeUndefined()
    expect(resolveProxyForUrl(new URL('http://[::1]:3000/api'), env)).toBeUndefined()
  })

  it('bypasses proxy for hosts matching NO_PROXY', () => {
    const env = {
      HTTPS_PROXY: 'http://127.0.0.1:7890',
      NO_PROXY: 'internal.local,.corp.example',
    }
    expect(resolveProxyForUrl(new URL('https://internal.local/index.json'), env)).toBeUndefined()
    expect(resolveProxyForUrl(new URL('https://api.corp.example/index.json'), env)).toBeUndefined()
    expect(resolveProxyForUrl(new URL('https://cdn.jsdelivr.net/gh/test.json'), env)?.href).toBe('http://127.0.0.1:7890/')
  })

  it('falls back gracefully when only SOCKS5 ALL_PROXY is set and prefers HTTPS_PROXY when both exist', () => {
    expect(
      resolveProxyForUrl(new URL('https://cdn.jsdelivr.net/gh/test.json'), {
        ALL_PROXY: 'socks5://127.0.0.1:7890',
      }),
    ).toBeUndefined()

    expect(
      resolveProxyForUrl(new URL('https://cdn.jsdelivr.net/gh/test.json'), {
        HTTPS_PROXY: 'http://127.0.0.1:7890',
        ALL_PROXY: 'socks5://127.0.0.1:7890',
      })?.href,
    ).toBe('http://127.0.0.1:7890/')
  })
})

describe('createRestrictedHttpClient with HTTP_PROXY', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('routes remote HTTPS requests through HTTPS_PROXY via CONNECT', async () => {
    let connectTarget = ''
    const proxyServer = http.createServer((_req, res) => {
      res.writeHead(405).end()
    })
    proxyServer.on('connect', (req, socket) => {
      connectTarget = req.url ?? ''
      socket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      socket.destroy()
    })
    await new Promise<void>(resolve => proxyServer.listen(0, '127.0.0.1', () => resolve()))
    try {
      const address = proxyServer.address()
      const port = typeof address === 'object' && address ? address.port : 0
      vi.stubEnv('HTTPS_PROXY', `http://127.0.0.1:${port}`)
      const client = createRestrictedHttpClient()
      await expect(
        client.getJson('https://example.com/dsh-index.json', new AbortController().signal),
      ).rejects.toThrow('catalog request failed: http')
      expect(connectTarget).toBe('example.com:443')
    } finally {
      await new Promise<void>(resolve => proxyServer.close(() => resolve()))
    }
  })
})
