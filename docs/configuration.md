# Configuration

Parime is configured through the Fable settings object, which can be passed when creating the Fable instance or loaded from a JSON file.

## Settings

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `Product` | string | `"Parime"` | Application name identifier |
| `ProductVersion` | string | `"1.0.0"` | Application version string |
| `APIServerPort` | number | `9999` | Port for the HTTP server to listen on |
| `ParimeBinaryStorageRoot` | string | `"./parime-binary-storage/"` | Root directory for binary file storage |
| `RestifyConfiguration` | object | `{ strictNext: true, handleUpgrades: false }` | Configuration passed to the Restify server |

## Example Configuration

```json
{
  "Product": "MyDataLake",
  "ProductVersion": "1.0.0",
  "APIServerPort": 8080,
  "ParimeBinaryStorageRoot": "/var/data/parime/",
  "RestifyConfiguration": {
    "strictNext": true
  }
}
```

## Binary Storage Root

The `ParimeBinaryStorageRoot` setting controls where binary files are stored on the filesystem. The directory is created automatically during initialization if it does not exist.

Files are organized under this root as `{root}/{category}/{hash-path-segments}`. For example, with a root of `./data/`, a category of `images` and a hash of `2024/photos/vacation.jpg`, the file would be stored at `./data/images/2024/photos/vacation.jpg`.

## Restify Configuration

The `RestifyConfiguration` object is passed to the Restify server constructor when Parime creates the server. Parime sets `handleUpgrades` to `false` whatever this object says: it answers HTTP upgrade requests itself, from the Node http server's `upgrade` event, rather than routing them through Restify (see [WebSocket Protocol](websocket.md)).

If the Fable instance already has an `OratorServiceServer` when Parime starts, Parime uses that server as it is and leaves its upgrade handling to the host. The Lake WebSocket route then only takes an upgrade if the host's server routes upgrades through Restify (`handleUpgrades: true`).

| RestifyConfiguration Key | Default | Description |
|--------------------------|---------|-------------|
| `strictNext` | `true` | Enforce calling `next()` in route handlers |
| `handleUpgrades` | `false` | Always `false` on a server Parime creates; Parime answers upgrades itself |

## Default Options File

Parime ships with a default options file at `source/Parime-Server-Options.json`:

```json
{
  "Product": "Parime",
  "ProductVersion": "1.0.0",
  "APIServerPort": 9999,
  "ParimeBinaryStorageRoot": "./parime-binary-storage/",
  "RestifyConfiguration": {
    "strictNext": true,
    "handleUpgrades": false
  }
}
```

Any settings you provide when creating the Fable instance are merged on top of these defaults.
