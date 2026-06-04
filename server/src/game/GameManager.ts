import { GameTable, TableConfig } from './GameTable';

class GameManager {
  private tables = new Map<string, GameTable>();

  createTable(config: TableConfig): GameTable {
    const table = new GameTable(config);
    this.tables.set(config.tableId, table);
    return table;
  }

  getTable(tableId: string): GameTable | undefined {
    return this.tables.get(tableId);
  }

  getAllTables(): GameTable[] {
    return Array.from(this.tables.values());
  }

  removeTable(tableId: string): void {
    const table = this.tables.get(tableId);
    if (table) {
      table.destroy();
      this.tables.delete(tableId);
    }
  }
}

export const gameManager = new GameManager();
