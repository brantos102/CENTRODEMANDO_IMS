import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cantidadExportable as q} from '../public/cantidades.mjs';
import {tablaInventario,csv} from '../src/centro/reportes.mjs';
import {xlsxLibro} from '../src/centro/archivos.mjs';
import {inflateRawSync} from 'node:zlib';
test('cantidades exportadas eliminan solo ceros decimales, conservan precisión, ceros y ausencias',async()=>{
 for(const [a,b]of [['165.000000000','165'],['165.250000000','165.25'],['-4.500000000','-4.5'],['0.000000000','0'],[null,''],['0.000000001','0.000000001'],['999999999999999999999.999999999','999999999999999999999.999999999']])assert.equal(q(a),b);
 const tabla=tablaInventario({codigo_operativo:'261202_DEGSO'},[{sku:'00165.000',serie:'00123',posicion:'001.000',depot:'165.000000000',conteo_1:'0.000000000',conteo_2:null,conteo_final:'165.250000000',ajuste:'-0.250000000',resultado:{fisico:'165.000000000',desfase:'0.000000000',resultado:'CORRECTO'}}]);
 assert.equal(tabla[1][6],'00165.000');assert.equal(tabla[1][8],'00123');assert.equal(tabla[1][14],'001.000');assert.deepEqual(tabla[1].slice(16,19),['165','165','0']);assert.deepEqual(tabla[1].slice(21,25),['0','','165.25','-0.25']);assert.ok(!csv(tabla).includes('165.000000000'));
 const b=await xlsxLibro([{nombre:'INVENTARIOS',filas:tabla}]);let pos=0,texto='';while(b.readUInt32LE(pos)===0x04034b50){const size=b.readUInt32LE(pos+18),name=b.readUInt16LE(pos+26),extra=b.readUInt16LE(pos+28),start=pos+30+name+extra;const contenido=b.subarray(start,start+size);texto+=(b.readUInt16LE(pos+8)===8?inflateRawSync(contenido):contenido).toString();pos=start+size;}
 assert.match(texto,/>165</);assert.match(texto,/00165.000/);assert.ok(!texto.includes('165.000000000'));
});
