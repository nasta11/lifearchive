// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

contract ProofVault {
    struct Entry {
        address owner;
        uint64 createdAt;
        bytes32 metaHash;
        string cid;
    }

    mapping(bytes32 => Entry) private entries;

    event Registered(
        address indexed owner,
        bytes32 indexed docHash,
        bytes32 indexed metaHash,
        string cid,
        uint64 createdAt
    );

    error InvalidHash();
    error AlreadyRegistered();
    error NotFound();

    function register(bytes32 docHash, string calldata cid, bytes32 metaHash) external {
        if (docHash == bytes32(0)) revert InvalidHash();
        if (entries[docHash].owner != address(0)) revert AlreadyRegistered();

        entries[docHash] = Entry({
            owner: msg.sender,
            createdAt: uint64(block.timestamp),
            metaHash: metaHash,
            cid: cid
        });

        emit Registered(msg.sender, docHash, metaHash, cid, uint64(block.timestamp));
    }

    function getEntry(bytes32 docHash) external view returns (Entry memory) {
        Entry memory e = entries[docHash];
        if (e.owner == address(0)) revert NotFound();
        return e;
    }
}
