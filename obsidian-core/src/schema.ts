import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import definitions from '../../shared/schemas/definitions.json';
const ajv = new Ajv({allErrors:true, strict:false});
addFormats(ajv);
ajv.addSchema(definitions);
export function validate(name:string, value:unknown):void {
  const check=ajv.getSchema(`${definitions.$id}#/$defs/${name}`);
  if(!check) throw new Error(`Unknown schema ${name}`);
  if(!check(value)) throw new Error(`Invalid ${name}: ${ajv.errorsText(check.errors)}`);
}
