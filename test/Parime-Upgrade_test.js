/**
 * Parime upgrade handling
 *
 * Parime serves WebSocket upgrades from its http server's 'upgrade' event, not through restify.
 * Node stops timing a socket once it hands it to that event, so every upgrade has to be answered:
 * the Lake path is accepted, and any other path gets a 400 and is closed. Before this, restify's
 * upgrade routing left an upgrade to the static management app open for good, and a client reset
 * on it was an uncaught ECONNRESET that stopped the process.
 *
 * Runs a Parime server on port 0, driven by raw sockets.
 */
const libAssert = require('assert');
const libNet = require('net');
const libCrypto = require('crypto');
const libFS = require('fs');
const libPath = require('path');

const libPict = require('pict');

const WS_PATH = '/1.0/WebSocket/Lake';
const PROMPT_MS = 1000;

const STORAGE_ROOT = libPath.join(__dirname, 'tmp-upgrade-storage');

function upgradeRequest(pPath)
{
	return 'GET ' + pPath + ' HTTP/1.1\r\n'
		+ 'Host: 127.0.0.1\r\n'
		+ 'Upgrade: websocket\r\n'
		+ 'Connection: Upgrade\r\n'
		+ 'Sec-WebSocket-Key: ' + libCrypto.randomBytes(16).toString('base64') + '\r\n'
		+ 'Sec-WebSocket-Version: 13\r\n'
		+ '\r\n';
}

/**
 * Send one upgrade request on a raw socket. Calls back once the server closes the socket, once
 * the response head has arrived (when pUntilHead is set), or after PROMPT_MS, whichever is first:
 * { Closed, StatusLine }.
 */
function sendUpgrade(pPort, pPath, pUntilHead, fCallback)
{
	let tmpData = '';
	let tmpFinished = false;
	let tmpTimer = null;
	let tmpSocket = libNet.createConnection(pPort, '127.0.0.1', () => { tmpSocket.write(upgradeRequest(pPath)); });

	let fFinish = (pClosed) =>
	{
		if (tmpFinished)
		{
			return;
		}
		tmpFinished = true;
		clearTimeout(tmpTimer);
		tmpSocket.destroy();
		return fCallback({ Closed: pClosed, StatusLine: tmpData.split('\r\n')[0] });
	};

	tmpTimer = setTimeout(() => fFinish(false), PROMPT_MS);
	tmpSocket.on('data', (pChunk) =>
		{
			tmpData += pChunk.toString('latin1');
			if (pUntilHead && (tmpData.indexOf('\r\n\r\n') >= 0))
			{
				fFinish(false);
			}
		});
	tmpSocket.on('close', () => fFinish(true));
	tmpSocket.on('error', () => { /* a reset from the server shows up as close */ });
}

function expectLakeOpens(pPort, fDone)
{
	sendUpgrade(pPort, WS_PATH, true, (pResult) =>
		{
			libAssert.strictEqual(pResult.Closed, false, 'the Lake WebSocket should stay open');
			libAssert.strictEqual(pResult.StatusLine, 'HTTP/1.1 101 Switching Protocols');
			return fDone();
		});
}

function expectRefusedPromptly(pPort, pPath, fDone)
{
	let tmpStart = Date.now();
	sendUpgrade(pPort, pPath, false, (pResult) =>
		{
			libAssert.strictEqual(pResult.StatusLine, 'HTTP/1.1 400 Bad Request');
			libAssert.strictEqual(pResult.Closed, true, 'the server should close the socket');
			libAssert.ok((Date.now() - tmpStart) < PROMPT_MS, 'the server should answer at once');
			return fDone();
		});
}

suite
(
	'Parime upgrade handling',
	function ()
	{
		let _Pict = null;
		let _Port = 0;

		suiteSetup
		(
			function (fDone)
			{
				this.timeout(30000);
				libFS.rmSync(STORAGE_ROOT, { recursive: true, force: true });

				_Pict = new libPict(
					{
						Product: 'ParimeUpgradeTest',
						ProductVersion: '1.0.0',
						APIServerPort: 0,
						LogStreams: [],
						ParimeBinaryStorageRoot: libPath.join(STORAGE_ROOT, 'binary'),
						'Bibliograph-Storage-FS-Path': libPath.join(STORAGE_ROOT, 'bibliograph')
					});

				_Pict.addServiceType('ParimeServer', require('../source/Parime-Server.js'));
				_Pict.instantiateServiceProvider('ParimeServer').initialize(
					(pError) =>
					{
						if (pError)
						{
							return fDone(pError);
						}
						_Port = _Pict.OratorServiceServer.server.address().port;
						return fDone();
					});
			}
		);

		suiteTeardown
		(
			function (fDone)
			{
				_Pict.OratorServiceServer.server.close(
					() =>
					{
						libFS.rmSync(STORAGE_ROOT, { recursive: true, force: true });
						return fDone();
					});
			}
		);

		test
		(
			'the Lake WebSocket path still opens',
			function (fDone)
			{
				expectLakeOpens(_Port, fDone);
			}
		);

		test
		(
			'an upgrade to the static management app is answered with a 400 and closed promptly',
			function (fDone)
			{
				expectRefusedPromptly(_Port, '/1.0/ManagementApp/index.html', fDone);
			}
		);

		test
		(
			'an upgrade to a path with no route is answered with a 400 and closed promptly',
			function (fDone)
			{
				expectRefusedPromptly(_Port, '/nope', fDone);
			}
		);

		test
		(
			'a Lake client that closes without a close frame has its socket closed',
			function (fDone)
			{
				// The client sends FIN after the handshake. The server has to end its side too: the
				// client socket only closes once both sides have.
				let tmpData = '';
				let tmpTimer = null;
				let tmpFinished = false;
				let fFinish = (pError) =>
				{
					if (tmpFinished)
					{
						return;
					}
					tmpFinished = true;
					clearTimeout(tmpTimer);
					tmpSocket.destroy();
					return fDone(pError);
				};
				let tmpSocket = libNet.createConnection(_Port, '127.0.0.1', () => { tmpSocket.write(upgradeRequest(WS_PATH)); });
				tmpSocket.on('error', () => { /* reported through fFinish */ });
				tmpSocket.on('data', (pChunk) =>
					{
						tmpData += pChunk.toString('latin1');
						if ((tmpData.indexOf('\r\n\r\n') >= 0) && !tmpTimer)
						{
							tmpSocket.end();
							tmpTimer = setTimeout(() => fFinish(new Error('the server left the Lake socket half-open')), PROMPT_MS);
						}
					});
				tmpSocket.on('close', () =>
					{
						if (!tmpTimer)
						{
							return fFinish(new Error('the server closed the socket before the handshake'));
						}
						if (tmpData.split('\r\n')[0] !== 'HTTP/1.1 101 Switching Protocols')
						{
							return fFinish(new Error('unexpected handshake answer: ' + tmpData.split('\r\n')[0]));
						}
						return fFinish();
					});
			}
		);

		test
		(
			'a client reset on an upgrade socket does not stop the process',
			function (fDone)
			{
				// Reset while the server holds each socket: one on the Lake path and one on the static
				// management app. Before the fix the second one was an uncaught ECONNRESET, which mocha
				// reports as a failure of this test.
				let tmpSockets = [ WS_PATH, '/1.0/ManagementApp/index.html' ].map(
					(pPath) =>
					{
						let tmpSocket = libNet.createConnection(_Port, '127.0.0.1', () => { tmpSocket.write(upgradeRequest(pPath)); });
						tmpSocket.on('error', () => { /* expected after the reset */ });
						return tmpSocket;
					});
				setTimeout(
					() =>
					{
						tmpSockets.forEach((pSocket) => { if (!pSocket.destroyed) { pSocket.resetAndDestroy(); } });
						setTimeout(() => expectLakeOpens(_Port, fDone), 200);
					}, 200);
			}
		);
	}
);
