import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ReflectMetadataProvider } from '@mikro-orm/core';
import { Migrator } from '@mikro-orm/migrations';
import { defineConfig } from '@mikro-orm/postgresql';
import { Wallet } from '../../modules/wallet/entities/wallet.entity';
import { WalletLedgerEntry } from '../../modules/wallet/entities/wallet-ledger-entry.entity';
import { InboxMessage } from '../../modules/wagering/entities/inbox-message.entity';
import { WagerTransaction } from '../../modules/wagering/entities/wager-transaction.entity';

const envFilePath = resolve(__dirname, '../../../.env');
if (existsSync(envFilePath)) {
  process.loadEnvFile(envFilePath);
}

const clientUrl = process.env.DATABASE_URL;
if (!clientUrl) {
  throw new Error('DATABASE_URL must be set before initializing MikroORM.');
}

export default defineConfig({
  clientUrl,
  metadataProvider: ReflectMetadataProvider,
  entities: [Wallet, WalletLedgerEntry, InboxMessage, WagerTransaction],
  entitiesTs: [Wallet, WalletLedgerEntry, InboxMessage, WagerTransaction],
  discovery: {
    warnWhenNoEntities: false,
  },
  extensions: [Migrator],
  migrations: {
    path: './dist/migrations',
    pathTs: './src/migrations',
    transactional: true,
    allOrNothing: true,
  },
  debug: false,
});
