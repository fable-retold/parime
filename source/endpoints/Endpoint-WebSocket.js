const libOratorEndpoint = require('../orator-extensions/Orator-Endpoint.js');
const libParimeWebSocketHandler = require('../services/Parime-WebSocketHandler.js');

const WEBSOCKET_PATH = '/1.0/WebSocket/Lake';

const _DefaultOptions = (
	{
		"EndpointIdentifier": 'WebSocket',
		"EndpointMethods":
		{
			"GET":
				[
					{
						"Path": WEBSOCKET_PATH,
						"Function": "handleUpgrade"
					}
				]
		}
	});

class EndpointWebSocket extends libOratorEndpoint
{
	constructor(pFable, pOptions, pServiceHash)
	{
		let tmpOptions = Object.assign({}, JSON.parse(JSON.stringify(_DefaultOptions)), pOptions);
		super(pFable, tmpOptions, pServiceHash);
	}

	onInitialize(fCallback)
	{
		// Wire the WebSocket handler service
		if (!('ParimeWebSocketHandler' in this.fable))
		{
			this.fable.addServiceType('ParimeWebSocketHandler', libParimeWebSocketHandler);
			this.fable.instantiateServiceProvider('ParimeWebSocketHandler');
		}
		return fCallback();
	}

	/**
	 * GET /1.0/WebSocket/Lake
	 *
	 * When Parime creates its own service server it serves upgrades from the http server's
	 * 'upgrade' event (ParimeWebSocketHandler.serveUpgrades), so this route only answers plain
	 * GETs with a 400. An upgrade reaches it only on a host's service server that routes
	 * upgrades through restify (handleUpgrades: true).
	 */
	handleUpgrade(pRequest, pResponse, fNext)
	{
		let tmpWSHandler = this.fable.ParimeWebSocketHandler;

		// Check if this is an upgrade request
		if (!pRequest.isUpgradeRequest || !pRequest.isUpgradeRequest())
		{
			// Not an upgrade request — check headers manually
			let tmpUpgradeHeader = (pRequest.headers['upgrade'] || '').toLowerCase();
			let tmpConnectionHeader = (pRequest.headers['connection'] || '').toLowerCase();

			if (tmpUpgradeHeader !== 'websocket' || tmpConnectionHeader.indexOf('upgrade') < 0)
			{
				pResponse.send(400, { Error: 'This endpoint requires a WebSocket upgrade request.' });
				return fNext();
			}
		}

		try
		{
			let tmpUpgrade = pResponse.claimUpgrade();
			tmpWSHandler.acceptUpgrade(pRequest, tmpUpgrade.socket, tmpUpgrade.head);
		}
		catch (pError)
		{
			this.fable.log.error(`WebSocket upgrade error: ${pError.message}`, pError);
			pResponse.send(500, { Error: `WebSocket upgrade failed: ${pError.message}` });
			return fNext();
		}
	}
}

module.exports = EndpointWebSocket;
module.exports.default_options = _DefaultOptions;
module.exports.WEBSOCKET_PATH = WEBSOCKET_PATH;
