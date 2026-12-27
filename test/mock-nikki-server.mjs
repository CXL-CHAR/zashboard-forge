/*
 * 模拟 Mihomo Forge Nikki 多人隔离模式的 Clash API + WebSocket 服务，
 * 用于在本地开发或浏览器中端到端验证 zashboard-forge 的两级用户视图。
 *
 * 运行:
 *   node test/mock-nikki-server.mjs --port 9999
 * 访问面板并连接 http://127.0.0.1:9999 (密钥留空) 即可。
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { parseArgs } from 'node:util'

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const buildNikkiFixture = () => {
  const now = new Date().toISOString()
  const proxies = {}

  proxies.DIRECT = { name: 'DIRECT', type: 'Direct', udp: true, history: [], alive: true }
  proxies.REJECT = { name: 'REJECT', type: 'Reject', udp: false, history: [], alive: true }

  const makeNode = (name, type, delay, providerName) => {
    proxies[name] = {
      name,
      type,
      udp: true,
      xudp: type === 'Shadowsocks',
      alive: delay > 0,
      history: [{ time: now, delay }],
      'provider-name': providerName,
    }
  }

  // 主用户「阿明」节点
  const ownerNodes = {
    hk: ['[主机场] 🇭🇰 香港 IEPL 01', '[主机场] 🇭🇰 香港 IEPL 02', '[主机场] 🇭🇰 香港 03'],
    jp: ['[主机场] 🇯🇵 东京 01', '[主机场] 🇯🇵 大阪 02'],
    sg: ['[主机场] 🇸🇬 新加坡 01', '[主机场] 🇸🇬 新加坡 02'],
    us: ['[主机场] 🇺🇸 洛杉矶 01', '[主机场] 🇺🇸 硅谷 AI 02'],
    other: ['[主机场] 🇬🇧 伦敦 01', '[主机场] 🇩🇪 法兰克福 01'],
    info: ['[主机场] 剩余流量：428.6 GB', '[主机场] 套餐到期：2027-06-30'],
  }
  makeNode(ownerNodes.hk[0], 'Shadowsocks', 42, 'p_main')
  makeNode(ownerNodes.hk[1], 'Shadowsocks', 56, 'p_main')
  makeNode(ownerNodes.hk[2], 'Trojan', 78, 'p_main')
  makeNode(ownerNodes.jp[0], 'AnyTLS', 68, 'p_main')
  makeNode(ownerNodes.jp[1], 'AnyTLS', 84, 'p_main')
  makeNode(ownerNodes.sg[0], 'Trojan', 92, 'p_main')
  makeNode(ownerNodes.sg[1], 'Trojan', 110, 'p_main')
  makeNode(ownerNodes.us[0], 'Vless', 165, 'p_main')
  makeNode(ownerNodes.us[1], 'Vless', 152, 'p_main')
  makeNode(ownerNodes.other[0], 'Vmess', 218, 'p_main')
  makeNode(ownerNodes.other[1], 'Vmess', 0, 'p_main')
  makeNode(ownerNodes.info[0], 'Shadowsocks', 0, 'p_main')
  makeNode(ownerNodes.info[1], 'Shadowsocks', 0, 'p_main')

  // 室友「室友A」节点
  const roomA = {
    hk: ['[A订阅] 🇭🇰 HK-BGP-01', '[A订阅] 🇭🇰 HK-BGP-02'],
    jp: ['[A订阅] 🇯🇵 JP-Tokyo-01', '[A订阅] 🇯🇵 JP-Tokyo-02'],
    us: ['[A订阅] 🇺🇸 US-SJ-01'],
    other: ['[A订阅] 🇹🇼 TW-Taipei-01'],
  }
  makeNode(roomA.hk[0], 'Hysteria2', 49, 'u_m2__p1')
  makeNode(roomA.hk[1], 'Hysteria2', 64, 'u_m2__p1')
  makeNode(roomA.jp[0], 'Hysteria2', 71, 'u_m2__p1')
  makeNode(roomA.jp[1], 'Hysteria2', 88, 'u_m2__p1')
  makeNode(roomA.us[0], 'Vless', 176, 'u_m2__p1')
  makeNode(roomA.other[0], 'Trojan', 63, 'u_m2__p1')

  // 室友「小王」节点（单入口 preset）
  const roomB = ['[小王] 🇸🇬 SG-01', '[小王] 🇯🇵 JP-01', '[小王] 🇭🇰 HK-01']
  makeNode(roomB[0], 'Vmess', 105, 'u_m3__p1')
  makeNode(roomB[1], 'Vmess', 79, 'u_m3__p1')
  makeNode(roomB[2], 'Vmess', 53, 'u_m3__p1')

  // 室友「老李」节点（默认选 DIRECT）
  const roomC = {
    hk: ['[老李] 🇭🇰 香港优化 01'],
    us: ['[老李] 🇺🇸 美国 01'],
    other: ['[老李] 🇰🇷 首尔 01'],
  }
  makeNode(roomC.hk[0], 'Trojan', 58, 'u_m4__p1')
  makeNode(roomC.us[0], 'Trojan', 190, 'u_m4__p1')
  makeNode(roomC.other[0], 'Trojan', 94, 'u_m4__p1')

  const groupNames = []
  const addGroup = (name, type, all, chosen) => {
    groupNames.push(name)
    proxies[name] = {
      name,
      type,
      all,
      now: chosen ?? all[0],
      history: [{ time: now, delay: 0 }],
      alive: true,
      udp: true,
      hidden: false,
    }
  }

  // 1) 主用户：阿明（完整配置 + AI 自定义组 + 机场信息）
  addGroup(
    '[阿明] 🚀 节点选择',
    'Selector',
    [
      '[阿明] 🇭🇰 香港',
      '[阿明] 🇯🇵 日本',
      '[阿明] 🇸🇬 新加坡',
      '[阿明] 🇺🇸 美国',
      '[阿明] 🌐 其他地区',
      '[阿明] 🤖 AI 服务',
      'DIRECT',
    ],
    '[阿明] 🇭🇰 香港',
  )
  addGroup('[阿明] 🇭🇰 香港', 'Selector', ownerNodes.hk, ownerNodes.hk[0])
  addGroup('[阿明] 🇯🇵 日本', 'Selector', ownerNodes.jp, ownerNodes.jp[0])
  addGroup('[阿明] 🇸🇬 新加坡', 'Selector', ownerNodes.sg, ownerNodes.sg[0])
  addGroup('[阿明] 🇺🇸 美国', 'Selector', ownerNodes.us, ownerNodes.us[1])
  addGroup('[阿明] 🌐 其他地区', 'Selector', ownerNodes.other, ownerNodes.other[0])
  addGroup(
    '[阿明] 🤖 AI 服务',
    'URLTest',
    [ownerNodes.us[1], ownerNodes.jp[0], ownerNodes.sg[0]],
    ownerNodes.us[1],
  )
  addGroup('[阿明] 📊 机场信息', 'Selector', ownerNodes.info, ownerNodes.info[0])

  // 2) 室友：室友A（多地区预设）
  addGroup(
    '[室友A] 🚀 节点选择',
    'Selector',
    ['[室友A] 🇭🇰 香港', '[室友A] 🇯🇵 日本', '[室友A] 🇺🇸 美国', '[室友A] 🌐 其他地区', 'DIRECT'],
    '[室友A] 🇯🇵 日本',
  )
  addGroup('[室友A] 🇭🇰 香港', 'Selector', roomA.hk, roomA.hk[0])
  addGroup('[室友A] 🇯🇵 日本', 'Selector', roomA.jp, roomA.jp[0])
  addGroup('[室友A] 🇺🇸 美国', 'Selector', roomA.us, roomA.us[0])
  addGroup('[室友A] 🌐 其他地区', 'Selector', roomA.other, roomA.other[0])

  // 3) 室友：小王（精简单入口）
  addGroup('[小王] 🚀 节点选择', 'Selector', [...roomB, 'DIRECT'], roomB[2])

  // 4) 室友：老李（默认直连）
  addGroup(
    '[老李] 🚀 节点选择',
    'Selector',
    ['[老李] 🇭🇰 香港', '[老李] 🇺🇸 美国', '[老李] 🌐 其他地区', 'DIRECT'],
    'DIRECT',
  )
  addGroup('[老李] 🇭🇰 香港', 'Selector', roomC.hk, roomC.hk[0])
  addGroup('[老李] 🇺🇸 美国', 'Selector', roomC.us, roomC.us[0])
  addGroup('[老李] 🌐 其他地区', 'Selector', roomC.other, roomC.other[0])

  proxies.GLOBAL = {
    name: 'GLOBAL',
    type: 'Selector',
    now: '[阿明] 🚀 节点选择',
    all: [...groupNames, 'DIRECT', 'REJECT'],
    history: [],
    alive: true,
  }

  const providers = {
    p_main: {
      name: 'p_main',
      type: 'Proxy',
      vehicleType: 'HTTP',
      updatedAt: now,
      proxies: [
        ...ownerNodes.hk,
        ...ownerNodes.jp,
        ...ownerNodes.sg,
        ...ownerNodes.us,
        ...ownerNodes.other,
      ].map((n) => proxies[n]),
      subscriptionInfo: { Upload: 1.2e10, Download: 1.8e11, Total: 5e11, Expire: 1814371200 },
    },
    u_m2__p1: {
      name: 'u_m2__p1',
      type: 'Proxy',
      vehicleType: 'HTTP',
      updatedAt: now,
      proxies: [...roomA.hk, ...roomA.jp, ...roomA.us, ...roomA.other].map((n) => proxies[n]),
      subscriptionInfo: { Upload: 4e9, Download: 6.2e10, Total: 2e11, Expire: 1806508800 },
    },
  }

  const activeConnections = [
    {
      id: 'c-aming-1',
      metadata: {
        network: 'tcp',
        type: 'TProxy',
        sourceIP: '192.168.1.10',
        destinationIP: '142.250.72.14',
        sourcePort: '51012',
        destinationPort: '443',
        host: 'www.youtube.com',
        process: '',
      },
      upload: 420000,
      download: 28500000,
      start: now,
      chains: [ownerNodes.hk[0], '[阿明] 🇭🇰 香港', '[阿明] 🚀 节点选择'],
      rule: 'SubRule',
      rulePayload: 'user_owner',
    },
    {
      id: 'c-aming-2',
      metadata: {
        network: 'tcp',
        type: 'TProxy',
        sourceIP: '192.168.1.10',
        destinationIP: '104.18.32.47',
        sourcePort: '51044',
        destinationPort: '443',
        host: 'chatgpt.com',
        process: '',
      },
      upload: 120000,
      download: 3400000,
      start: now,
      chains: [ownerNodes.us[1], '[阿明] 🤖 AI 服务'],
      rule: 'SubRule',
      rulePayload: 'user_owner',
    },
    {
      id: 'c-rooma-1',
      metadata: {
        network: 'udp',
        type: 'TProxy',
        sourceIP: '192.168.1.21',
        destinationIP: '151.101.1.69',
        sourcePort: '49811',
        destinationPort: '443',
        host: 'github.com',
        process: '',
      },
      upload: 95000,
      download: 11200000,
      start: now,
      chains: [roomA.jp[0], '[室友A] 🇯🇵 日本', '[室友A] 🚀 节点选择'],
      rule: 'SubRule',
      rulePayload: 'user_m2',
    },
    {
      id: 'c-xiaowang-1',
      metadata: {
        network: 'tcp',
        type: 'TProxy',
        sourceIP: '192.168.1.35',
        destinationIP: '1.1.1.1',
        sourcePort: '60021',
        destinationPort: '443',
        host: 'store.steampowered.com',
        process: '',
      },
      upload: 48000,
      download: 6800000,
      start: now,
      chains: [roomB[2], '[小王] 🚀 节点选择'],
      rule: 'SubRule',
      rulePayload: 'user_m3',
    },
  ]

  return { proxies, providers, activeConnections }
}

const websocketFrame = (text) => {
  const payload = Buffer.from(text)
  let header
  if (payload.length < 126) {
    header = Buffer.from([0x81, payload.length])
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x81
    header[1] = 126
    header.writeUInt16BE(payload.length, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x81
    header[1] = 127
    header.writeBigUInt64BE(BigInt(payload.length), 2)
  }
  return Buffer.concat([header, payload])
}

export const createNikkiMockServer = async ({ port = 9999 } = {}) => {
  const { proxies, providers, activeConnections } = buildNikkiFixture()
  const configs = {
    port: 7890,
    'socks-port': 7891,
    'mixed-port': 7890,
    mode: 'rule',
    'log-level': 'warning',
    'allow-lan': true,
    tun: { enable: false, stack: 'mixed' },
    'mode-list': ['rule', 'global', 'direct'],
  }

  const json = (res, data) => {
    res.writeHead(200, { 'content-type': 'application/json', ...CORS })
    res.end(JSON.stringify(data))
  }

  const readBody = (req) =>
    new Promise((resolve) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        try {
          resolve(JSON.parse(body))
        } catch {
          resolve({})
        }
      })
    })

  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      return res.end()
    }
    if (pathname === '/version') return json(res, { version: 'v1.19.10', meta: true })
    if (pathname === '/configs') {
      if (req.method === 'PATCH') {
        const patch = await readBody(req)
        Object.assign(configs, patch, patch.tun ? { tun: { ...configs.tun, ...patch.tun } } : {})
      }
      return json(res, configs)
    }
    if (pathname === '/proxies') return json(res, { proxies })
    if (pathname === '/providers/proxies') return json(res, { providers })
    if (pathname === '/providers/rules') return json(res, { providers: {} })
    if (pathname === '/rules') return json(res, { rules: [] })

    if (pathname.endsWith('/delay') || pathname.includes('/healthcheck')) {
      const m = pathname.match(/^\/proxies\/([^/]+)\/delay$/)
      const target = m ? decodeURIComponent(m[1]) : ''
      const delay = 35 + Math.floor(Math.random() * 90)
      if (target && proxies[target]) {
        proxies[target].history = [{ time: new Date().toISOString(), delay }]
      }
      return setTimeout(() => json(res, { delay }), 120)
    }

    if (pathname.startsWith('/proxies/') && req.method === 'PUT') {
      const groupName = decodeURIComponent(pathname.slice('/proxies/'.length))
      const { name } = await readBody(req)
      if (proxies[groupName] && name) {
        proxies[groupName].now = name
      }
      return json(res, {})
    }

    return json(res, {})
  })

  const sockets = new Set()
  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key']
    if (!key) return socket.destroy()

    const accept = createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64')

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    sockets.add(socket)
    const { pathname } = new URL(req.url, 'http://localhost')

    const send = (obj) => {
      if (!socket.destroyed) socket.write(websocketFrame(JSON.stringify(obj)))
    }

    let timer
    if (pathname === '/connections') {
      const push = () => {
        activeConnections[0].download += 380000
        activeConnections[1].download += 65000
        activeConnections[2].download += 185000
        activeConnections[3].download += 95000
        send({
          downloadTotal: activeConnections.reduce((s, c) => s + c.download, 0),
          uploadTotal: activeConnections.reduce((s, c) => s + c.upload, 0),
          connections: activeConnections,
        })
      }
      push()
      timer = setInterval(push, 1000)
    } else if (pathname === '/traffic') {
      timer = setInterval(() => send({ up: 45000, down: 725000 }), 1000)
    } else if (pathname === '/memory') {
      timer = setInterval(() => send({ inuse: 46 * 1024 * 1024, oslimit: 0 }), 1000)
    }

    const cleanup = () => {
      if (timer) clearInterval(timer)
      sockets.delete(socket)
    }
    socket.on('close', cleanup)
    socket.on('error', cleanup)
  })

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return {
    port: server.address().port,
    close: () => {
      for (const s of sockets) s.destroy()
      return new Promise((resolve) => server.close(resolve))
    },
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: { port: { type: 'string', default: '9999' } },
  })
  const mock = await createNikkiMockServer({ port: Number(values.port) })
  console.log(`Nikki multi-user mock server listening on http://127.0.0.1:${mock.port}`)
}
