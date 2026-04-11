import * as responses from '../server/responses';
import {Handler} from './Handler';
import {Context} from './IHandler';
import {Database} from '../database/Database';
import {isGameId, isPlayerId, isSpectatorId} from '../../common/Types';
import {Request} from '../Request';
import {Response} from '../Response';

export class ApiBackup extends Handler {
  public static readonly INSTANCE = new ApiBackup();
  private constructor() {
    super({validateServerId: true});
  }

  public override async get(req: Request, res: Response, ctx: Context): Promise<void> {
    const id = ctx.url.searchParams.get('id');
    if (!id) {
      responses.badRequest(req, res, 'missing id parameter');
      return;
    }

    const db = Database.getInstance();
    let gameId: string | undefined;

    try {
      if (isGameId(id)) {
        gameId = id;
      } else if (isPlayerId(id) || isSpectatorId(id)) {
        gameId = await db.getGameId(id);
      } else {
        responses.badRequest(req, res, 'invalid id parameter');
        return;
      }

      const serialized = await db.getGame(gameId);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${gameId}.json"`);
      responses.writeJson(res, ctx, serialized);
    } catch (err) {
      console.error(err);
      responses.notFound(req, res, 'game not found');
    }
  }
}
