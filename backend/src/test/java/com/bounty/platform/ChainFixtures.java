package com.bounty.platform;

import java.util.*;
import org.web3j.abi.FunctionEncoder;
import org.web3j.abi.datatypes.Type;
import org.web3j.crypto.Hash;
import org.web3j.protocol.core.methods.response.Log;

final class ChainFixtures {
  static final String PUBLISHER = "0x" + "1".repeat(40),
      WORKER = "0x" + "2".repeat(40),
      METADATA = "0x" + "3".repeat(64),
      PAIR = "0x" + "4".repeat(40);

  static String word(String value) {
    return "0".repeat(64 - value.length()) + value;
  }

  static String uint(long value) {
    return "0x" + word(Long.toHexString(value));
  }

  static String addressTopic(String address) {
    return "0x" + word(address.substring(2));
  }

  static String hash(long value) {
    return "0x" + word(Long.toHexString(value));
  }

  static Log log(
      String address,
      String signature,
      List<String> indexed,
      List<Type> ordinary,
      long block,
      long tx,
      int index,
      String blockHash) {
    var log = new Log();
    log.setAddress(address);
    log.setRemoved(false);
    log.setBlockNumber("0x" + Long.toHexString(block));
    log.setBlockHash(blockHash);
    log.setTransactionHash(hash(tx));
    log.setTransactionIndex("0x" + Long.toHexString(tx % 100));
    log.setLogIndex("0x" + Integer.toHexString(index));
    var topics = new ArrayList<String>();
    topics.add(Hash.sha3String(signature));
    topics.addAll(indexed);
    log.setTopics(topics);
    String data = FunctionEncoder.encodeConstructor(ordinary);
    log.setData(data.startsWith("0x") ? data : "0x" + data);
    return log;
  }
}
