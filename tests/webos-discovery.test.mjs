import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { discoverWebOs } from '../server/webos-discovery.mjs';

test('SSDP reconoce LG, descarta basura y direcciones externas sin abrir sockets', async () => {
    const socket = Object.assign(new EventEmitter(), {
        bind(port, ready) { ready(); },
        send() {}, close() {}, setBroadcast() {}, setMulticastTTL() {},
    });
    const requests = [];
    const discovery = discoverWebOs({
        timeout: 5, socketFactory: () => socket,
        async fetchImpl(url) {
            requests.push(url);
            return { ok: true, text: async () => '<friendlyName>Sala</friendlyName><modelName>OLED</modelName>' };
        },
    });
    const reply = (address, location, status = 'HTTP/1.1 200 OK') => {
        socket.emit('message', Buffer.from(
            `${status}\r\nST: urn:lge-com:service:webos-second-screen:1\r\nLOCATION: http://${location}/tv.xml\r\n\r\n`
        ), { address });
    };
    reply('192.168.1.2', '192.168.1.2');
    reply('192.168.1.2', '203.0.113.1');
    reply('192.168.1.2', '192.168.1.2.example.test');
    reply('192.168.1.3', '192.168.1.3', 'basura');
    reply('203.0.113.2', '192.168.1.4');
    socket.emit('message', Buffer.from('basura'), { address: '192.168.1.5' });
    const devices = await discovery;
    assert.deepEqual(requests, ['http://192.168.1.2/tv.xml']);
    assert.deepEqual(devices.map(d => [d.address, d.name, d.model]), [['192.168.1.2', 'Sala', 'OLED']]);
});
