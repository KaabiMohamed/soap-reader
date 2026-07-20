import * as http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { detectFault, injectWss, invokeSoap, prettyPrintXml } from '../src/core/invoke/soap-client'

const ECHO_RESPONSE = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><EchoResponse><value>42</value></EchoResponse></soapenv:Body></soapenv:Envelope>`

const FAULT_RESPONSE = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><soapenv:Fault><faultcode>soapenv:Server</faultcode><faultstring>Divide by zero</faultstring></soapenv:Fault></soapenv:Body></soapenv:Envelope>`

let server: http.Server
let baseUrl: string
let lastRequest: { headers: http.IncomingHttpHeaders; body: string } | null = null

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      lastRequest = { headers: req.headers, body }
      if (req.url === '/fault') {
        res.writeHead(500, { 'Content-Type': 'text/xml' })
        res.end(FAULT_RESPONSE)
      } else if (req.url === '/slow') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'text/xml' })
          res.end(ECHO_RESPONSE)
        }, 2000)
      } else {
        res.writeHead(200, { 'Content-Type': 'text/xml' })
        res.end(ECHO_RESPONSE)
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
})

const REQUEST_BODY = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><Echo/></soapenv:Body></soapenv:Envelope>`

describe('invokeSoap', () => {
  it('sends SOAP 1.1 with SOAPAction header and returns the response', async () => {
    const result = await invokeSoap({
      url: `${baseUrl}/echo`,
      body: REQUEST_BODY,
      soapVersion: '1.1',
      soapAction: 'urn:Echo',
      allowSelfSigned: false,
      timeoutMs: 5000
    })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(200)
    expect(result.timeMs).toBeGreaterThanOrEqual(0)
    expect(result.rawBody).toContain('EchoResponse')
    expect(result.prettyBody).toContain('  <soapenv:Body>')
    expect(result.fault).toBeUndefined()
    expect(lastRequest?.headers['soapaction']).toBe('"urn:Echo"')
    expect(lastRequest?.headers['content-type']).toBe('text/xml; charset=utf-8')
  })

  it('sends SOAP 1.2 with action in Content-Type', async () => {
    await invokeSoap({
      url: `${baseUrl}/echo`,
      body: REQUEST_BODY,
      soapVersion: '1.2',
      soapAction: 'urn:Echo',
      allowSelfSigned: false,
      timeoutMs: 5000
    })
    expect(lastRequest?.headers['content-type']).toBe(
      'application/soap+xml; charset=utf-8; action="urn:Echo"'
    )
    expect(lastRequest?.headers['soapaction']).toBeUndefined()
  })

  it('detects SOAP faults on error responses', async () => {
    const result = await invokeSoap({
      url: `${baseUrl}/fault`,
      body: REQUEST_BODY,
      soapVersion: '1.1',
      allowSelfSigned: false,
      timeoutMs: 5000
    })
    expect(result.status).toBe(500)
    expect(result.fault).toEqual({ code: 'soapenv:Server', string: 'Divide by zero' })
  })

  it('injects the WSS UsernameToken into the sent body', async () => {
    await invokeSoap({
      url: `${baseUrl}/echo`,
      body: REQUEST_BODY,
      soapVersion: '1.1',
      allowSelfSigned: false,
      timeoutMs: 5000,
      wss: { username: 'alice', password: 's3cret' }
    })
    expect(lastRequest?.body).toContain('<wsse:Username>alice</wsse:Username>')
    expect(lastRequest?.body).toContain('s3cret')
  })

  it('passes extra HTTP headers', async () => {
    await invokeSoap({
      url: `${baseUrl}/echo`,
      body: REQUEST_BODY,
      soapVersion: '1.1',
      extraHeaders: { 'X-Custom': 'hello' },
      allowSelfSigned: false,
      timeoutMs: 5000
    })
    expect(lastRequest?.headers['x-custom']).toBe('hello')
  })

  it('returns a clean error for connection refused', async () => {
    const result = await invokeSoap({
      url: 'http://127.0.0.1:1/nothing',
      body: REQUEST_BODY,
      soapVersion: '1.1',
      allowSelfSigned: false,
      timeoutMs: 5000
    })
    expect(result.status).toBe(0)
    expect(result.error).toBeTruthy()
  })

  it('times out slow endpoints', async () => {
    const result = await invokeSoap({
      url: `${baseUrl}/slow`,
      body: REQUEST_BODY,
      soapVersion: '1.1',
      allowSelfSigned: false,
      timeoutMs: 300
    })
    expect(result.error).toContain('timed out')
  })
})

describe('helpers', () => {
  it('injectWss handles self-closing, open and missing Header', () => {
    const wss = { username: 'u', password: 'p' }
    expect(injectWss('<s:Envelope><s:Header/><s:Body/></s:Envelope>', wss)).toContain(
      '<s:Header><wsse:Security'
    )
    expect(injectWss('<s:Envelope><s:Header></s:Header><s:Body/></s:Envelope>', wss)).toContain(
      '<s:Header><wsse:Security'
    )
    expect(injectWss('<s:Envelope><s:Body/></s:Envelope>', wss)).toContain(
      '<s:Envelope><s:Header><wsse:Security'
    )
  })

  it('detectFault handles SOAP 1.2 faults', () => {
    const xml = `<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"><env:Body><env:Fault><env:Code><env:Value>env:Receiver</env:Value></env:Code><env:Reason><env:Text xml:lang="en">Boom</env:Text></env:Reason></env:Fault></env:Body></env:Envelope>`
    expect(detectFault(xml)).toEqual({ code: 'env:Receiver', string: 'Boom' })
  })

  it('prettyPrintXml round-trips and indents', () => {
    const pretty = prettyPrintXml('<a><b>x</b><c/></a>')
    expect(pretty).toBe('<a>\n  <b>x</b>\n  <c/>\n</a>')
    expect(prettyPrintXml('not xml <<<')).toBeUndefined()
  })
})
