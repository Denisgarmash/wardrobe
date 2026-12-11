/** Adapters that are not the home network: virtual machines, WSL, VPNs. */
const VIRTUAL = /vethernet|wsl|hyper-v|virtual|vmware|vbox|docker|tailscale|zerotier|wireguard|vpn|tun|tap|loopback|bluetooth/i

function ranges(address) {
  const [a, b] = address.split('.').map(Number)
  return {
    // Given by the PC to itself when no router answered.
    selfAssigned: a === 169 && b === 254,
    // The range VPNs such as Tailscale use.
    shared: a === 100 && b >= 64 && b <= 127,
    home: a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31),
  }
}

/**
 * The IPv4 addresses of this PC, sorted into the ones a home router most likely gave it and the rest.
 * One of the likely ones goes into the DNS record.
 *
 * @param {NodeJS.Dict<import('node:os').NetworkInterfaceInfo[]>} interfaces
 * @returns {{ likely: string[], other: string[] }}
 */
export function homeAddresses(interfaces) {
  const likely = []
  const other = []
  for (const [name, nets] of Object.entries(interfaces)) {
    for (const net of nets ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue
      const range = ranges(net.address)
      if (range.selfAssigned) continue
      if (range.home && !VIRTUAL.test(name)) likely.push(net.address)
      else other.push(net.address)
    }
  }
  return { likely, other }
}
